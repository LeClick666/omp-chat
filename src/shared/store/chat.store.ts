import { create } from 'zustand';
import { watchSession, type SessionStream, type Transcript } from '@/shared/hooks/useStreamReconnect';
import { agent, errorText, request, workspace, type ImageBlock, type Model, type Models } from '@/shared/services/omp';
import { useChatsStore } from './chats.store';
import { toChatMessage, type ChatMessage } from './streaming.store';

export type Tools = 'full' | 'basic' | 'none';

type ChatState = Transcript & {
    chatId: string | null;
    cwd: string;
    revision: number;
    pending: boolean;
    manualCompact: boolean;
    compact: () => Promise<void>;
    compactNotice: string | null;
    steerQueued: (message: string) => Promise<void>;
    removeQueued: (message: string) => Promise<void>;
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

const empty: Transcript = {
    messages: [], generation: null, partial: null, running: false, activeTools: [], taskPlan: null, model: null, contextUsage: null,
    thinkingLevel: '', loading: false, error: null, connectionError: null, compacting: false, queue: [],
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

    async function command(body: { type: string; [key: string]: unknown }, changes: Partial<Transcript> = {}) {
        const { chatId, revision, pending } = get();
        if (pending) return;
        if (!chatId) {
            set(changes);
            return;
        }
        const compacting = body.type === 'compact';
        set({ pending: true, manualCompact: compacting, compactNotice: null, error: null });
        try {
            const { data } = await agent<{ removed?: boolean; promoted?: boolean } | undefined>(chatId, body);
            if (revision !== get().revision) return;
            if (body.type === 'promote_queued_message' && !data?.promoted) {
                throw new Error('Это сообщение уже нельзя передать в текущую задачу.');
            }
            if (data?.removed === false) throw new Error('Сообщение уже вышло из очереди.');
            if (compacting) set({ compactNotice: 'Контекст сжат. История чата сохранена.' });
            else set(changes);
        } catch (error) {
            if (revision !== get().revision) return;
            const message = errorText(error);
            if (compacting && /nothing to compact|session too small/i.test(message)) {
                set({ compactNotice: 'Диалог пока слишком короткий для сжатия.' });
            } else set({ error: message });
        } finally {
            if (revision === get().revision) {
                set({ pending: false, manualCompact: false });
                stream?.refresh();
            }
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
            const { chatId, pending, loading, running, queue, connectionError, model, tools, thinkingLevel, revision } = get();
            if (pending || loading || connectionError || (!text && !images.length)) return false;
            set({ pending: true, compactNotice: null, error: null });
            try {
                if (stream && (running || queue.length)) {
                    await stream.enqueue(text, images);
                    return true;
                }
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
                await agent(id, { type: 'prompt', message: text, images: images.length ? images : undefined });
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
        async compact() {
            const { chatId, pending, loading, connectionError, running, messages, queue } = get();
            if (!chatId || pending || loading || connectionError || running || !messages.length || queue.length) return;
            await command({ type: 'compact' });
        },
        steerQueued: message => command({ type: 'promote_queued_message', message }),
        removeQueued: message => command({ type: 'remove_queued_message', queue: 'followUp', message }),
        changeModel: model => command({ type: 'set_model', ...model }, { model, thinkingLevel: '', contextUsage: null }),
        changeThinking: level => command({ type: 'set_thinking_level', level }, { thinkingLevel: level }),
        stop: () => command({ type: 'abort' }, {}),
    };
});
