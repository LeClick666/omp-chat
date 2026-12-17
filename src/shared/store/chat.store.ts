import { create } from 'zustand';
import { watchSession, type QueueUpdate, type SessionStream, type Transcript } from '@/shared/hooks/useStreamReconnect';
import { agent, errorText, request, workspace, type AgentState, type ImageBlock, type Model, type Models } from '@/shared/services/omp';
import { useUIStore } from './ui.store';
import { useAskStore } from './ask.store';
import { shouldCompact } from './autoCompact';
import { savedQueue, tryLockQueue } from './queueStorage';
import { useChatsStore } from './chats.store';
import { toChatMessage, type ChatMessage } from './streaming.store';
import { selectNext, type PromptChoice } from './nextPrompt';

export type Tools = 'full' | 'basic' | 'none';

type ChatState = Transcript & {
    chatId: string | null;
    cwd: string;
    revision: number;
    pending: boolean;
    manualCompact: boolean;
    compact: () => Promise<void>;
    checkAutoCompact: (id: string, signal?: AbortSignal) => Promise<void>;
    compactNotice: string | null;
    steerQueued: (index: number) => Promise<boolean>;
    removeQueued: (index: number) => Promise<boolean>;
    retryQueue: () => Promise<boolean>;
    editQueued: (index: number) => Promise<boolean>;
    cancelEdit: () => Promise<boolean>;
    submitted: ChatMessage | null;
    shouldAnimateChat: boolean;
    tools: Tools;
    models: Models | null;
    modelError: string | null;
    loadModels: () => Promise<void>;
    open: (id: string | null, cwd?: string) => Promise<void>;
    send: (text: string, images: ImageBlock[]) => Promise<boolean>;
    changeModel: (model: Model) => Promise<void>;
    changeThinking: (level: string) => Promise<void>;
    stop: () => Promise<void>;
};

// The catalog supplies the default, but an existing session may override both the model and its effort.
export const modelLoading = (s: ChatState) => s.loading || (!s.models && s.modelError === null);

const empty: Transcript = {
    messages: [], generation: null, partial: null, running: false, activeTools: [], subagents: [], taskPlan: null, model: null, contextUsage: null,
    thinkingLevel: '', loading: false, error: null, connectionError: null, compacting: false, queue: [], queueEdit: null, next: null,
};

export const useChatStore = create<ChatState>((set, get) => {
    let stream: SessionStream | undefined;
    const refresh = useChatsStore.getState().fetchChats;

    function publish(change: Partial<Transcript>) {
        const { messages, submitted } = get();
        // OMP may persist the user entry only at the end of the first turn.
        // Replace the local bubble and publish the saved history atomically.
        if (submitted && change.messages && change.messages.length > messages.length) {
            set({ ...change, submitted: null });
        } else {
            set(change);
        }
    }

    async function editQueue(change: QueueUpdate) {
        const { pending, loading, revision, connectionError, next } = get();
        if (!stream || pending || loading || connectionError) return false;
        const optimistic = 'choice' in change ? { ...change.choice, items: next?.items ?? [] } : next;
        set({ pending: true, error: null, next: optimistic });
        try {
            await stream.editQueue(change);
            return revision === get().revision;
        } catch (error) {
            if (revision === get().revision) set({ error: errorText(error), next: get().next === optimistic ? next : get().next });
            return false;
        } finally {
            if (revision === get().revision) set({ pending: false });
        }
    }

    async function command(body: { type: string; [key: string]: unknown }, changes: Partial<Transcript> = {}) {
        const { chatId, revision, pending } = get();
        if (pending) return;
        if (!chatId) {
            set(changes);
            return;
        }
        set({ pending: true, compactNotice: null, error: null });
        try {
            await agent(chatId, body);
            if (revision === get().revision) set(changes);
        } catch (error) {
            if (revision === get().revision) set({ error: errorText(error) });
        } finally {
            if (revision === get().revision) {
                set({ pending: false });
                stream?.refresh();
            }
        }
    }

    async function choose(pick: PromptChoice) {
        const chat = get();
        if (chat.loading || chat.pending || chat.connectionError) return;
        if (chat.chatId && (chat.running || chat.compacting || chat.queue.length || chat.next)) {
            await editQueue({ choice: selectNext(chat, pick) });
        } else if (pick.model) {
            await command({ type: 'set_model', ...pick.model }, { model: pick.model, thinkingLevel: '', contextUsage: null });
        } else if (pick.thinkingLevel) {
            await command({ type: 'set_thinking_level', level: pick.thinkingLevel }, { thinkingLevel: pick.thinkingLevel });
        }
    }

    async function runCompact(id: string) {
        const selected = id === get().chatId;
        const revision = get().revision;
        if (selected) set({ pending: true, manualCompact: true, compactNotice: null, error: null });
        try {
            await agent(id, { type: 'compact' });
            if (id === get().chatId) set({ compactNotice: 'Контекст сжат. История чата сохранена.' });
        } catch (error) {
            const message = errorText(error);
            if (id !== get().chatId) console.warn('OMP: не удалось сжать контекст фонового чата', message);
            else if (/nothing to compact|session too small/i.test(message)) {
                set({ compactNotice: 'Диалог пока слишком короткий для сжатия.' });
            } else set({ error: message });
        } finally {
            if (selected && revision === get().revision) set({ pending: false, manualCompact: false });
            if (id === get().chatId) stream?.refresh();
        }
    }

    async function checkAutoCompact(id: string, signal?: AbortSignal) {
        // A foreground compact interrupts live turns. Check OMP's current
        // state, not the last rendered percentage or an old session on disk.
        const blocked = () => {
            const chat = get();
            return signal?.aborted || useAskStore.getState().has(id) || (chat.chatId === id &&
                (chat.pending || chat.loading || chat.connectionError || chat.compacting || chat.queueEdit ||
                    chat.queue.length || chat.subagents.length || (!signal && chat.running)));
        };
        if (blocked()) return;
        try {
            await tryLockQueue(id, async () => {
                const { state } = await request<{ state?: AgentState }>(
                    `agent/${encodeURIComponent(id)}?systemPrompt=0`, 'GET', undefined, signal);
                if (blocked() || !shouldCompact(state, useUIStore.getState().autoCompact)) return;
                const saved = await savedQueue(id);
                if (saved.edit || saved.next?.items.length) return;
                const { data } = await agent<{ subagents: { id: string }[] }>(id, { type: 'get_subagents' }, signal);
                if (data.subagents.length || blocked() || !shouldCompact(state, useUIStore.getState().autoCompact)) return;
                await runCompact(id);
            });
        } catch (error) {
            if (!signal?.aborted) console.warn('OMP: не удалось проверить автокомпакт', errorText(error));
        }
    }

    return {
        ...empty,
        chatId: null,
        cwd: workspace,
        revision: 0,
        pending: false,
        manualCompact: false,
        compactNotice: null,
        submitted: null,
        shouldAnimateChat: false,
        tools: 'full',
        models: null,
        modelError: null,
        async loadModels() {
            const { cwd } = get();
            set({ models: null, modelError: null });
            try {
                const models = await request<Models>(`models?cwd=${encodeURIComponent(cwd)}`);
                if (cwd === get().cwd) set({ models, modelError: models.modelError ?? null });
            } catch (error) {
                if (cwd === get().cwd) set({ modelError: errorText(error) });
            }
        },
        async open(chatId, cwd = workspace) {
            stream?.close();
            stream = undefined;
            const revision = get().revision + 1;
            set({
                ...empty, chatId, revision, cwd, loading: !!chatId, pending: false, manualCompact: false,
                compactNotice: null, submitted: null, shouldAnimateChat: false,
            });
            if (!chatId) return;
            const lookup = () => useChatsStore.getState().chats.find(chat => chat.id === chatId);
            if (!lookup()) await refresh();
            if (revision !== get().revision) return;
            const chat = lookup();
            if (!chat) {
                set({ connectionError: useChatsStore.getState().error || 'Чат не найден на этом компьютере.', loading: false });
                return;
            }
            set({ cwd: chat.cwd });
            stream = watchSession(chatId, publish, refresh);
        },
        async send(text, images) {
            const { chatId, pending, loading, running, queue, queueEdit, connectionError, model, tools, thinkingLevel, revision } = get();
            if (pending || loading || connectionError || (!text && !images.length)) return false;
            if (queueEdit) return editQueue({ token: queueEdit.token, replacement: { message: text, images } });
            set({ pending: true, compactNotice: null, error: null });
            try {
                let id = chatId;
                if (!id) {
                    const created = await request<{ sessionId: string }>('agent/new', 'POST', {
                        type: 'ensure_session', cwd: get().cwd, ...model,
                        thinkingLevel: thinkingLevel || undefined,
                        toolNames: tools === 'full' ? undefined : tools === 'basic' ? ['read', 'bash', 'edit', 'write'] : [],
                    });
                    if (revision !== get().revision) return false;
                    id = created.sessionId;
                    if (!id) throw new Error('OMP не вернул идентификатор чата.');
                }
                const before = get().messages.length;
                if (stream) {
                    if (!await stream.send(text, images, running || !!queue.length)) return true;
                } else await agent(id, { type: 'prompt', message: text, images: images.length ? images : undefined });
                if (revision !== get().revision) return true;
                if (!chatId) history.pushState(null, '', `/c/${encodeURIComponent(id)}`);
                const submitted = get().messages.length > before ? null : toChatMessage('submitted', {
                    role: 'user', content: images.length ? [{ type: 'text', text }, ...images] : text,
                });
                // The command can be acknowledged before agent_start. Clear
                // the old board now, but don't mask new live tasks until disk sync.
                if (submitted && !get().running) stream?.beginPrompt();
                set({ chatId: id, running: true, submitted, shouldAnimateChat: !chatId });
                if (stream) void stream.sync();
                else stream = watchSession(id, publish, refresh);
                void refresh();
                return true;
            } catch (error) {
                if (revision === get().revision) set({ error: errorText(error) });
                return false;
            } finally {
                if (revision === get().revision) set({ pending: false });
            }
        },
        checkAutoCompact,
        async compact() {
            const { chatId, pending, loading, connectionError, running, messages, queue, queueEdit } = get();
            if (!chatId || pending || loading || connectionError || running || !messages.length || queue.length || queueEdit) return;
            await runCompact(chatId);
        },
        editQueued: index => editQueue({ index, queue: get().queue }),
        cancelEdit: async () => {
            const edit = get().queueEdit;
            return edit ? editQueue({ token: edit.token }) : false;
        },
        steerQueued: index => editQueue({ action: 'steer', index, queue: get().queue }),
        removeQueued: index => editQueue({ action: 'remove', index, queue: get().queue }),
        retryQueue: () => editQueue({ retry: true }),
        changeModel: model => choose({ model }),
        changeThinking: thinkingLevel => choose({ thinkingLevel }),
        stop: () => command({ type: 'abort' }, {}),
    };
});
