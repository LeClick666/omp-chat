import {
    agent, errorText, getContext, type ContextUsage, type Cursor,
    type ImageBlock, type Model, type SubagentPayload, type Update,
} from '@/shared/services/omp';
import { appendHistory, StreamingMessage, userMessageFromEvent, type ChatMessage, type Entry, type LiveReply, type ToolStep, type TurnStats } from '@/shared/store/streaming.store';
import { TaskPlans, type TaskPlan } from '@/shared/store/taskPlan';
import { SubagentRoster, type LiveSubagent } from '@/shared/store/subagents';
import { beginEdit, finishEdit, queueChanged, type QueueChange, type QueueEdit, type QueuedPrompt } from '@/shared/store/queueEdit';
import { editDraftKey, lockQueue, reserveQueueEdit, savedQueue, saveQueue } from '@/shared/store/queueStorage';
import { applyChoice, canStartPrompt, type NextPrompt, type PromptChoice } from '@/shared/store/nextPrompt';
import { observeQueue, queueUpdated, readAgent } from '@/shared/store/deferredQueue';
import { generationHistory, type Generation } from '@/shared/utils/tokenRate';
import { subscribeEvents } from './useAskSSE';

export type Transcript = {
    messages: Entry[];
    generation: Generation | null;
    partial: LiveReply | null;
    running: boolean;
    compacting: boolean;
    queue: string[];
    queueEdit: QueueEdit | null;
    next: NextPrompt | null;
    queueLoading: boolean;
    submitted: ChatMessage | null;
    activeTools: ToolStep[];
    subagents: LiveSubagent[];
    taskPlan: TaskPlan | null;
    model: Model | null;
    contextUsage: ContextUsage | null;
    thinkingLevel: string;
    loading: boolean;
    historyComplete: boolean;
    error: string | null;
    connectionError: string | null;
};

export type QueueUpdate = QueueChange | { choice: PromptChoice } | { retry: true }
    | { action: 'steer' | 'remove'; index: number; queue: string[] };

export interface SessionStream {
    beginPrompt(): void;
    sync(): Promise<void>;
    refresh(): void;
    send(message: string, images: ImageBlock[], followUp: boolean): Promise<boolean>;
    editQueue(change: QueueUpdate): Promise<void>;
    close(): void;
}

export function watchSession(id: string, publish: (state: Partial<Transcript>) => void, refreshList: () => void): SessionStream {
    const controller = new AbortController();
    const { signal } = controller;
    const partial = new StreamingMessage();
    const tools = new Map<string, ToolStep>();
    let messages: Entry[] = [];
    let turnStats: TurnStats = { tokens: 0 };
    let generation: Generation | null = null;
    const plans = new TaskPlans();
    const roster = new SubagentRoster();
    let needRoster = true;
    let rosterFrame = 0;
    let cursor: Cursor | undefined;
    let lastTokens: number | null = null;
    let usageCursor: Update['web'];
    let stateVersion = 0;
    let queueVersion = 0;
    let queue: string[] = [];
    let changingQueue = false;
    let queueRestored = false;
    let delivering = false;
    let storageAvailable = true;
    let next: NextPrompt | null = null;
    let followUpMode: string | undefined;
    let latest: Update['web'];
    let syncing = false;
    let requested = false;
    let timer = 0;
    let conflicts = 0;
    let frame = 0;
    let toolFrame = 0;

    function publishRoster() {
        if (rosterFrame) return;
        rosterFrame = requestAnimationFrame(() => {
            rosterFrame = 0;
            publish({ subagents: roster.rows });
        });
    }

    async function readRoster() {
        try {
            const updated = await roster.restore(async () => {
                const { data } = await agent<{ subagents: SubagentPayload[] }>(id, { type: 'get_subagents' }, signal);
                return data.subagents;
            });
            if (updated && !signal.aborted) publishRoster();
        } catch (error) {
            if (!signal.aborted) console.warn('OMP: список субагентов недоступен', errorText(error));
        }
    }

    function clearRoster() {
        if (roster.size) publishRoster();
        roster.clear();
    }

    function beginPrompt() {
        plans.beginPrompt();
        publish({ taskPlan: null });
    }

    function finishTodo(step: ToolStep) {
        if (!plans.complete(step)) return;
        // An in-flight agent response may still refer to the previous plan.
        stateVersion++;
        usageCursor = undefined;
        publish({ taskPlan: plans.current });
    }

    function publishTools() {
        if (toolFrame) return;
        toolFrame = requestAnimationFrame(() => {
            toolFrame = 0;
            publish({ activeTools: Array.from(tools.values()) });
        });
    }

    function visibleQueue(native: string[], held = next) {
        return held?.items.length ? native.concat(held.items.map(item => item.message)) : native;
    }

    function publishQueue(items?: string[]) {
        if (!items?.length && !queue.length) return;
        queue = items ?? [];
        if (!changingQueue && !delivering) publish({ queue: visibleQueue(queue) });
    }

    async function restoreQueue(refreshNative = false) {
        try {
            await lockQueue(id, async () => {
                if (signal.aborted) return;
                const saved = await savedQueue(id);
                if (refreshNative) await readState(latest);
                if (signal.aborted) return;
                next = saved.next;
                delivering = false;
                const change: Partial<Transcript> = { queue: visibleQueue(queue), queueEdit: saved.edit, next };
                if (!queueRestored) {
                    queueRestored = true;
                    change.queueLoading = false;
                }
                publish(change);
            });
        } catch (error) {
            storageAvailable = false;
            console.warn('Не удалось открыть сохранённую очередь', errorText(error));
            if (!signal.aborted && !queueRestored) {
                queueRestored = true;
                publish({ queueLoading: false });
            }
        }
    }

    const unbindQueue = observeQueue(change => {
        if (change.id !== id || changingQueue) return;
        if (change.delivering) delivering = true;
        else void restoreQueue(true);
    });
    restoreQueue(true);

    // Stats and queued messages are not part of the transcript cursor.
    async function readState(position?: Update['web']) {
        const version = ++stateVersion;
        const beforeQueue = queueVersion;
        usageCursor = position;
        try {
            const state = await readAgent(id, signal);
            if (signal.aborted || version !== stateVersion) return;
            followUpMode = state?.followUpMode;
            if (queueVersion === beforeQueue) publishQueue(state?.queuedMessages?.followUp);
            const usage = state?.contextUsage;
            plans.reconcile(state?.todoPhases);
            publish({ contextUsage: usage ?? (lastTokens === null ? null : { tokens: lastTokens }), taskPlan: plans.current });
        } catch (error) {
            if (signal.aborted || version !== stateVersion) return;
            usageCursor = undefined;
            console.warn('OMP: состояние агента недоступно', errorText(error));
        }
    }

    async function enqueue(message: string, images?: ImageBlock[]) {
        // Native follow-ups wait for the full answer, including tools. If that
        // answer finishes in flight, OMP starts the follow-up itself.
        if (followUpMode !== 'one-at-a-time') {
            await agent(id, { type: 'set_follow_up_mode', mode: 'one-at-a-time' });
            followUpMode = 'one-at-a-time';
        }
        const beforeQueue = queueVersion;
        await agent(id, { type: 'follow_up', message, images: images?.length ? images : undefined });
        if (!changingQueue && !signal.aborted && queueVersion === beforeQueue) refresh();
    }

    async function send(message: string, images: ImageBlock[], followUp: boolean) {
        return lockQueue(id, async () => {
            const saved = storageAvailable || next ? await savedQueue(id) : null;
            if (saved?.edit) throw new Error(queueChanged);
            // Keep queued turns in our durable queue so context compaction can
            // run between the current answer and the next prompt. OMP's native
            // follow-up queue would start too early for that decision.
            const staged = saved?.next ?? (followUp || queue.length ? { items: [] } : null);
            const item = { message, images: images.length ? images : undefined };
            if (staged) {
                const state = followUp || staged.items.length || queue.length ? await readAgent(id) : undefined;
                if (followUp || staged.items.length || queue.length || !canStartPrompt(state)) {
                    staged.items.push(item);
                    await saveQueue(id, { next: staged });
                    queueUpdated(id, staged);
                    return false;
                }
                await applyChoice(staged, body => agent(id, body));
            }
            await agent(id, { type: 'prompt', ...item });
            if (staged) {
                await saveQueue(id, { next: null });
                queueUpdated(id, null);
            }
            return true;
        });
    }

    // A navigation inside the app is safe. Closing the document between native
    // queue operations could interrupt a withdrawal before the next checkpoint.
    function protectQueue(event: BeforeUnloadEvent) {
        event.preventDefault();
        event.returnValue = true;
    }

    function editQueue(change: QueueUpdate) {
        const reservation = 'index' in change || 'token' in change ? reserveQueueEdit(id) : null;
        return lockQueue(id, async () => {
            const saved = await savedQueue(id);
            const existing = saved.edit;
            if (('index' in change || 'token' in change) && existing?.token !== ('token' in change ? change.token : undefined)) {
                if (!signal.aborted) publish({ queueEdit: existing });
                throw new Error(queueChanged);
            }
            const state = await readAgent(id, 'choice' in change ? undefined : signal);
            const native = state?.queuedMessages?.followUp ?? [];
            const current = visibleQueue(native, saved.next);
            if ('index' in change && (current.length !== change.queue.length || current.some((item, i) => item !== change.queue[i]))) {
                refresh();
                throw new Error(queueChanged);
            }

            // Finish a withdrawal even when the user navigates to another chat.
            window.addEventListener('beforeunload', protectQueue);
            changingQueue = true;
            async function takeNative(message: string) {
                const { data } = await agent<{ removed: boolean; images?: ImageBlock[]; imagesDropped?: boolean }>(
                    id, { type: 'remove_queued_message', queue: 'followUp', message });
                return data;
            }
            const actions = {
                async take(message: string) {
                    if (native === current) return takeNative(message);
                    const index = native.indexOf(message);
                    if (index >= 0) {
                        native.splice(index, 1);
                        return takeNative(message);
                    }
                    const held = saved.next?.items;
                    const slot = held?.findIndex(item => item.message === message) ?? -1;
                    if (!held || slot < 0) return { removed: false };
                    return { removed: true, ...held.splice(slot, 1)[0] };
                },
                async enqueue(message: string, images?: ImageBlock[]) {
                    if (saved.next) saved.next.items.push({ message, images });
                    else await enqueue(message, images);
                },
                async save(edit: QueueEdit | null) {
                    await saveQueue(id, { edit, next: saved.next });
                    saved.edit = edit;
                },
            };
            try {
                if ('choice' in change) {
                    const store = async (items: QueuedPrompt[]) => {
                        const { model, thinkingLevel } = change.choice;
                        const updated = model || thinkingLevel || items.length
                            ? { model, thinkingLevel, items, error: saved.next?.error } : null;
                        await saveQueue(id, { next: updated });
                        saved.next = updated;
                    };
                    const held = saved.next?.items ?? [];
                    if (!native.length) await store(held);
                    else await beginEdit(native, 0, {
                        take: takeNative, enqueue,
                        save: edit => store(edit ? edit.items.concat(held) : held),
                    });
                } else if ('retry' in change) {
                    if (saved.next?.error) {
                        delete saved.next.error;
                        await saveQueue(id, { next: saved.next });
                    }
                } else if ('action' in change) {
                    const { action, index } = change;
                    if (index < native.length) {
                        const message = native[index];
                        if (action === 'remove') {
                            if (!(await takeNative(message)).removed) throw new Error(queueChanged);
                        } else {
                            const { data } = await agent<{ promoted: boolean }>(id, { type: 'promote_queued_message', message });
                            if (!data.promoted) throw new Error(queueChanged);
                        }
                    } else {
                        const held = saved.next!.items;
                        const slot = index - native.length;
                        const item = held[slot];
                        if (action === 'steer') {
                            if (item.imagesDropped) throw new Error('Прикрепите изображение заново через редактор очереди.');
                            await agent(id, { type: 'steer', message: item.message, images: item.images });
                        }
                        held.splice(slot, 1);
                        if (!held.length) delete saved.next!.error;
                        await saveQueue(id, { next: saved.next });
                    }
                } else if ('index' in change) await beginEdit(current, change.index, actions);
                else await finishEdit(existing!, current, actions, change.replacement);
            } finally {
                window.removeEventListener('beforeunload', protectQueue);
                if (saved.edit?.token !== existing?.token) {
                    try { localStorage.removeItem(editDraftKey(id)); }
                    catch (error) { console.warn('Не удалось очистить черновик очереди', error); }
                }
                // The response can arrive before the last queue_update on SSE.
                if (!signal.aborted && (!('choice' in change) || native.length)) await readState(latest);
                next = saved.next;
                if (!signal.aborted) publish({ queue: visibleQueue(queue), queueEdit: saved.edit, next });
                queueUpdated(id, next);
                changingQueue = false;
            }
        }).finally(async () => {
            if (!reservation) return;
            reservation();
            try {
                const saved = await savedQueue(id);
                queueUpdated(id, saved.next);
            } catch (error) {
                if (!signal.aborted) console.warn('Не удалось возобновить очередь после редактирования', errorText(error));
            }
        });
    }

    function scheduleSync() {
        if (!timer) timer = window.setTimeout(sync, 150);
    }

    // Serialize cursor advances. A newer event must win over the live portion
    // of an in-flight snapshot, but its committed entries are still authoritative.
    async function sync() {
        clearTimeout(timer);
        timer = 0;
        requested = true;
        if (syncing) return;
        syncing = true;
        try {
            while (requested && !signal.aborted) {
                requested = false;
                const snapshot = await getContext(id, cursor, signal);
                if (signal.aborted) return;
                const { context, live } = snapshot;
                messages = appendHistory(messages, snapshot, turnStats);
                generation = generationHistory(generation, snapshot);
                // Each assistant request already counts its input and cache. Summing
                // turns would count the preceding conversation many times.
                const last = context.messages.findLast(message =>
                    (message.role === 'assistant' && message.usage?.totalTokens) || message.customType === 'compaction');
                if (last || snapshot.mode === 'replace') {
                    lastTokens = last?.usage?.totalTokens ?? last?.details?.tokensAfter ?? null;
                }
                cursor = snapshot.cursor;
                if (snapshot.hasMore) {
                    requested = true;
                    continue;
                }
                conflicts = 0;
                plans.restore(messages, live?.todoPhases, context.todoPhases);
                const change: Partial<Transcript> = {
                    messages, generation, loading: false, historyComplete: true,
                    connectionError: null, taskPlan: plans.current,
                };
                if (!live) {
                    clearRoster();
                    needRoster = true;
                    usageCursor = undefined;
                    stateVersion++;
                    publishQueue();
                    change.contextUsage = lastTokens === null ? null : { tokens: lastTokens };
                } else if (usageCursor?.streamId !== live.cursor.streamId || usageCursor.sequence !== live.cursor.sequence) {
                    void readState(live.cursor);
                }
                if (live && needRoster) {
                    needRoster = false;
                    void readRoster();
                }
                if (context.model) change.model = context.model;
                if (context.configuredThinkingLevel) change.thinkingLevel = context.configuredThinkingLevel;
                if (!live || !latest || latest.streamId !== live.cursor.streamId || latest.sequence <= live.cursor.sequence) {
                    latest = live?.cursor;
                    change.running = !!(live?.isStreaming || live?.isPromptRunning || live?.isCompacting);
                    change.compacting = !!live?.isCompacting;
                    partial.reset(live?.streamingMessageId, live?.streamingMessage);
                    change.partial = change.running ? partial.current() : null;
                    tools.clear();
                    if (live && change.running) {
                        for (const tool of live.toolEvents) {
                            tools.set(tool.toolCallId, { ...tool, kind: 'tool', status: 'running' });
                        }
                    }
                    change.activeTools = Array.from(tools.values());
                }
                publish(change);
            }
        } catch (error) {
            if (signal.aborted) return;
            const message = errorText(error);
            // Session indexes can briefly lag behind the sidebar while a chat is
            // opening. Keep the skeleton visible and retry before exposing a
            // real connection error.
            const transientNotFound = !cursor && !messages.length && message.endsWith('Session not found');
            const firstWrite = transientNotFound || (!!latest && !cursor?.lastEntryId && message.endsWith('Session not found'));
            if ((firstWrite || message.endsWith('Session changed while indexing history')) && ++conflicts <= 4) {
                scheduleSync();
            } else publish({ connectionError: message, loading: false });
        } finally {
            syncing = false;
        }
    }

    function refresh() {
        usageCursor = undefined;
        void sync();
    }

    function reconnect() {
        needRoster = true;
        refresh();
    }

    const disconnect = subscribeEvents({ kind: 'session', sessionId: id }, event => {
        if (signal.aborted) return;
        if (event.type === 'connected') {
            reconnect();
            return;
        }
        // Child activity isn't in the parent's transcript cursor. A task tool
        // can finish immediately yet leave multiple children working in parallel.
        if (event.type === 'subagent_lifecycle' || event.type === 'subagent_progress' || event.type === 'subagent_event') {
            if (event.payload) {
                const updated = roster.update(event.payload);
                if (updated === 'refresh') void readRoster();
                else if (updated) publishRoster();
            }
            return;
        }
        if (event.type === 'queue_update' && event.followUp) {
            queueVersion++;
            publishQueue(event.followUp);
            return;
        }
        if (event.web) {
            if (latest?.streamId === event.web.streamId && latest.sequence >= event.web.sequence) return;
            latest = event.web;
        }
        switch (event.type) {
            case 'agent_start':
                beginPrompt();
                tools.clear();
                partial.reset();
                publish({ running: true, partial: null, error: null, activeTools: [] });
                break;
            case 'message_start':
            case 'message_update':
                if (typeof event.message === 'object' && event.message.role !== 'assistant') {
                    // Queued follow-ups can share one agent_start.
                    if (event.type === 'message_start' && event.message.role === 'user') {
                        beginPrompt();
                        const submitted = userMessageFromEvent(event, `submitted-${Date.now()}`);
                        const last = messages.at(-1);
                        const visible = submitted && (event.messageId
                            ? messages.some(item => item.role === 'user' && item.id === event.messageId)
                            : last?.role === 'user' && last.message === submitted.message);
                        if (submitted && !visible) publish({ submitted });
                        // The backend message is already authoritative, but the
                        // cursor may not expose it until the answer starts.
                        void sync();
                    }
                    break;
                }
                if (partial.apply(event) && !frame) {
                    frame = requestAnimationFrame(() => {
                        frame = 0;
                        publish({ partial: partial.current() });
                    });
                }
                break;
            case 'tool_execution_start':
            case 'tool_execution_update':
            case 'tool_execution_end': {
                const { toolCallId } = event;
                if (!toolCallId) break;
                const current = tools.get(toolCallId);
                const toolName = event.toolName ?? current?.toolName;
                if (!toolName) break;
                const finished = event.type === 'tool_execution_end';
                const failed = event.isError || event.result?.isError;
                const step: ToolStep = {
                    kind: 'tool', toolCallId, toolName,
                    status: finished ? (failed ? 'error' : 'complete') : 'running',
                    args: event.args ?? current?.args,
                    partialResult: event.partialResult ?? current?.partialResult,
                    result: event.result,
                };
                tools.set(toolCallId, step);
                publishTools();
                if (finished) {
                    finishTodo(step);
                    scheduleSync();
                }
                break;
            }
            case 'message_end': {
                const result = event.message;
                if (typeof result === 'object' && result.role === 'toolResult') {
                    // Some transports send the result only on message_end.
                    if (result.toolCallId && result.toolName && result.details?.phases) {
                        const call = tools.get(result.toolCallId);
                        if (!call?.result?.details?.phases) finishTodo({
                            kind: 'tool', status: result.isError ? 'error' : 'complete', toolCallId: result.toolCallId,
                            toolName: result.toolName, args: call?.args, result,
                        });
                    }
                    scheduleSync();
                } else void sync();
                break;
            }
            case 'agent_end':
                if (event.isTerminal === false) break;
                // Detached children may still be running. Reconcile rather
                // than hiding them when the parent finishes its own answer.
                if (roster.size) needRoster = true;
                refreshList();
                void sync();
                break;
            case 'manual_compaction_start':
            case 'auto_compaction_start':
                publish({ compacting: true, running: true });
                break;
            case 'manual_compaction_end':
            case 'auto_compaction_end':
            case 'config_update':
                refresh();
                break;
            case 'todo_auto_clear':
                beginPrompt();
                void sync();
                break;
            case 'todo_reminder':
            case 'prompt_result':
            case 'model_changed':
            case 'thinking_level_changed':
                void sync();
                break;
            case 'prompt_error':
            case 'agent_error':
            case 'error':
                if (roster.size) needRoster = true;
                publish({ error: event.error || (typeof event.message === 'string' ? event.message : 'Ошибка OMP') });
                void sync();
                break;
        }
    }, connectionError => {
        // The event subscription can fail before the first context snapshot
        // (for example while a session is still being registered). Let the
        // initial history request decide whether the session really is gone.
        if (!cursor && !messages.length) return;
        publish({ connectionError, loading: false });
    });
    window.addEventListener('focus', reconnect);
    void sync();
    return {
        beginPrompt, sync, refresh, send, editQueue,
        close() {
            controller.abort();
            unbindQueue();
            disconnect();
            clearTimeout(timer);
            cancelAnimationFrame(frame);
            cancelAnimationFrame(toolFrame);
            cancelAnimationFrame(rosterFrame);
            window.removeEventListener('focus', reconnect);
        },
    };
}
