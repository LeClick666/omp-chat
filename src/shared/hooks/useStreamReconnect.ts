import {
    agent, errorText, getContext, request, type AgentState, type ContextUsage, type Cursor,
    type ImageBlock, type Model, type TodoPhase, type Update,
} from '@/shared/services/omp';
import { appendHistory, StreamingMessage, type Entry, type LiveReply, type ToolStep } from '@/shared/store/streaming.store';
import { subscribeEvents } from './useAskSSE';

export type Transcript = {
    messages: Entry[];
    partial: LiveReply | null;
    running: boolean;
    compacting: boolean;
    queue: string[];
    activeTools: ToolStep[];
    taskPlan: { id: string; phases: TodoPhase[] } | null;
    model: Model | null;
    contextUsage: ContextUsage | null;
    thinkingLevel: string;
    loading: boolean;
    error: string | null;
    connectionError: string | null;
};

export interface SessionStream {
    sync(): Promise<void>;
    refresh(): void;
    enqueue(text: string, images: ImageBlock[]): Promise<void>;
    close(): void;
}

// OMP returns the session's last plan even for a prompt that has no tasks.
// Only a successful creation in this prompt owns the panel, not a view or a
// progress update. Keep its identity through subsequent appends and status changes.
function promptPlanId(messages: Entry[]) {
    const user = messages.findLastIndex(entry => entry.role === 'user');
    if (user < 0) return;
    for (let i = user + 1; i < messages.length; i++) {
        const entry = messages[i];
        if (entry.role !== 'work') continue;
        for (const step of entry.steps) {
            if (step.kind !== 'tool' || step.toolName !== 'todo' || step.status !== 'complete') continue;
            if (step.args?.op === 'init' || step.args?.op === 'append') return step.toolCallId;
        }
    }
}

export function watchSession(id: string, publish: (state: Partial<Transcript>) => void, refreshList: () => void): SessionStream {
    const controller = new AbortController();
    const { signal } = controller;
    const partial = new StreamingMessage();
    const tools = new Map<string, ToolStep>();
    let messages: Entry[] = [];
    let planId: string | undefined;
    let previousPlanId: string | undefined;
    let cursor: Cursor | undefined;
    let lastTokens: number | null = null;
    let usageCursor: Update['web'];
    let stateVersion = 0;
    let queueVersion = 0;
    let hasQueue = false;
    let followUpMode: string | undefined;
    let latest: Update['web'];
    let syncing = false;
    let requested = false;
    let timer = 0;
    let conflicts = 0;
    let frame = 0;
    let toolFrame = 0;

    // A user message may reach the stream before its history entry. Ignore
    // snapshots still pointing to the previous plan during that gap.
    function beginPrompt() {
        if (planId && planId !== previousPlanId) {
            previousPlanId = planId;
            publish({ taskPlan: null });
        }
    }

    function publishTools() {
        if (toolFrame) return;
        toolFrame = requestAnimationFrame(() => {
            toolFrame = 0;
            publish({ activeTools: Array.from(tools.values()) });
        });
    }

    function publishQueue(queue?: string[]) {
        if (!queue?.length && !hasQueue) return;
        hasQueue = !!queue?.length;
        publish({ queue: queue ?? [] });
    }

    // Stats and queued messages are not part of the transcript cursor.
    async function readState(position?: Update['web']) {
        const version = ++stateVersion;
        const beforeQueue = queueVersion;
        usageCursor = position;
        try {
            const { state } = await request<{ state?: AgentState }>(`agent/${encodeURIComponent(id)}`, 'GET', undefined, signal);
            if (signal.aborted || version !== stateVersion) return;
            followUpMode = state?.followUpMode;
            if (queueVersion === beforeQueue) publishQueue(state?.queuedMessages?.followUp);
            const usage = state?.contextUsage;
            publish({ contextUsage: usage ?? (lastTokens === null ? null : { tokens: lastTokens }) });
        } catch (error) {
            if (signal.aborted || version !== stateVersion) return;
            usageCursor = undefined;
            console.warn('OMP: состояние агента недоступно', errorText(error));
        }
    }

    async function enqueue(message: string, images: ImageBlock[]) {
        // Native follow-ups wait for the full answer, including tools. If that
        // answer finishes in flight, OMP starts the follow-up itself.
        if (followUpMode !== 'one-at-a-time') {
            await agent(id, { type: 'set_follow_up_mode', mode: 'one-at-a-time' });
            followUpMode = 'one-at-a-time';
        }
        const beforeQueue = queueVersion;
        await agent(id, { type: 'follow_up', message, images: images.length ? images : undefined });
        if (!signal.aborted && queueVersion === beforeQueue) refresh();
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
                messages = appendHistory(messages, snapshot);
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
                const phases = live?.todoPhases ?? context.todoPhases;
                planId = phases?.length ? promptPlanId(messages) : undefined;
                const change: Partial<Transcript> = {
                    messages, loading: false, connectionError: null,
                    taskPlan: planId && planId !== previousPlanId && phases ? { id: planId, phases } : null,
                };
                if (!live) {
                    usageCursor = undefined;
                    stateVersion++;
                    publishQueue();
                    change.contextUsage = lastTokens === null ? null : { tokens: lastTokens };
                } else if (usageCursor?.streamId !== live.cursor.streamId || usageCursor.sequence !== live.cursor.sequence) {
                    void readState(live.cursor);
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
            // OMP rejects an index read if the desktop agent appended during it.
            if (message.endsWith('Session changed while indexing history') && ++conflicts <= 2) scheduleSync();
            else publish({ connectionError: message, loading: false });
        } finally {
            syncing = false;
        }
    }

    function refresh() {
        usageCursor = undefined;
        void sync();
    }

    const disconnect = subscribeEvents({ kind: 'session', sessionId: id }, event => {
        if (signal.aborted) return;
        if (event.type === 'connected') {
            refresh();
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
                    if (event.type === 'message_start' && event.message.role === 'user') beginPrompt();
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
                tools.set(toolCallId, {
                    kind: 'tool', toolCallId, toolName,
                    status: finished ? (failed ? 'error' : 'complete') : 'running',
                    args: event.args ?? current?.args,
                    partialResult: event.partialResult ?? current?.partialResult,
                    result: event.result,
                });
                publishTools();
                if (finished) scheduleSync();
                break;
            }
            case 'message_end':
                if (typeof event.message === 'object' && event.message.role === 'toolResult') scheduleSync();
                else void sync();
                break;
            case 'agent_end':
                if (event.isTerminal === false) break;
                refreshList();
                void sync();
                break;
            case 'auto_compaction_start':
                publish({ compacting: true, running: true });
                break;
            case 'auto_compaction_end':
            case 'config_update':
                refresh();
                break;
            case 'todo_auto_clear':
            case 'todo_reminder':
            case 'prompt_result':
            case 'model_changed':
            case 'thinking_level_changed':
                void sync();
                break;
            case 'prompt_error':
            case 'agent_error':
            case 'error':
                publish({ error: event.error || (typeof event.message === 'string' ? event.message : 'Ошибка OMP') });
                void sync();
                break;
        }
    }, connectionError => publish({ connectionError }));
    window.addEventListener('focus', refresh);
    void sync();
    return {
        sync, refresh, enqueue,
        close() {
            controller.abort();
            disconnect();
            clearTimeout(timer);
            cancelAnimationFrame(frame);
            cancelAnimationFrame(toolFrame);
            window.removeEventListener('focus', refresh);
        },
    };
}
