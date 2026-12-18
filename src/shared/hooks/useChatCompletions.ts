import { useEffect, useState } from 'preact/hooks';
import { request, type AgentState, type OmpMessage, type Update } from '@/shared/services/omp';
import { useChatStore } from '@/shared/store/chat.store';
import { useChatsStore } from '@/shared/store/chats.store';
import { bindCompletionSignals, reportCompletion } from '@/shared/store/completion.store';
import { bindDeferredQueues, observeQueue } from '@/shared/store/deferredQueue';
import { activeSessionIds, activityState, shouldKeepActivityWatcher } from '@/shared/utils/chatActivity';
import { subscribeEvents } from './useAskSSE';

type Reply = OmpMessage & { stopReason?: string; aborted?: boolean };
type SessionEvent = Update & {
    message?: Reply | string;
    messages?: Reply[];
    errorMessage?: string;
    stopReason?: string;
    aborted?: boolean;
    agentInvoked?: boolean;
};

function failed(result: SessionEvent | Reply) {
    return result.aborted || result.isError || result.errorMessage || result.stopReason === 'error' || result.stopReason === 'aborted';
}

function isAnswer(message: Reply) {
    if (failed(message) || message.stopReason === 'toolUse') return false;
    return !Array.isArray(message.content) || !message.content.some(block => block.type === 'toolCall');
}

function watchActivity(id: string, publish: (id: string, busy: boolean) => void, onIdle: (signal: AbortSignal) => void) {
    let prompt = false;
    let compacting = false;
    let bash = false;
    let error = false;
    let answer: boolean | undefined;
    let queued = 0;
    let followUp = false;
    let cursor: Update['web'];
    let metadata: AbortController | undefined;
    let reconnect = false;

    function updateBusy() {
        publish(id, prompt || compacting || bash);
    }

    // Loaded does not mean busy. Snapshots can restore or clear a spinner,
    // never prove a successful completion (especially after a lost connection).
    function snapshot() {
        metadata?.abort();
        metadata = new AbortController();
        const { signal } = metadata;
        void request<AgentState | { state?: AgentState }>(`agent/${encodeURIComponent(id)}`, 'GET', undefined, signal).then(response => {
            if (signal.aborted) return;
            const state = activityState(response);
            compacting = !!state?.isCompacting;
            prompt = !!(state?.isStreaming || (state?.isPromptRunning && !compacting));
            bash = !!state?.isBashRunning;
            queued = state?.queuedMessages?.followUp?.length ?? 0;
            followUp = false;
            answer = undefined;
            error = false;
            updateBusy();
        }, () => { if (!signal.aborted) reconnect = true; });
    }

    function receive(event: SessionEvent) {
        if (event.type === 'connected') {
            if (reconnect) snapshot();
            reconnect = true;
            return;
        }
        if (event.web) {
            if (cursor?.streamId === event.web.streamId && cursor.sequence >= event.web.sequence) return;
            cursor = event.web;
        }
        const message = typeof event.message === 'object' ? event.message : undefined;
        let checkCompact = false;
        switch (event.type) {
            case 'queue_update': {
                const next = event.followUp?.length ?? 0;
                followUp = queued > next;
                queued = next;
                if (next) metadata?.abort();
                return;
            }
            case 'agent_start':
            case 'auto_retry_start':
                prompt = true;
                error = false;
                answer = undefined;
                followUp = false;
                break;
            case 'message_start':
            case 'message_end':
                if (message?.role === 'user') {
                    // OMP can dequeue between message_start and message_end of the
                    // next user message. Keep the previous answer until that boundary.
                    if (event.type === 'message_end') {
                        if (followUp && answer && !error && !compacting) reportCompletion(id, event.web);
                        followUp = false;
                        answer = undefined;
                    }
                    if (!prompt) error = false;
                    prompt = true;
                } else if (message?.role === 'assistant') {
                    prompt = true;
                    answer = event.type === 'message_end' ? isAnswer(message) : undefined;
                    if (failed(message)) error = true;
                } else if (message?.role === 'bashExecution' && event.type === 'message_end') {
                    bash = false;
                } else return;
                break;
            case 'manual_compaction_start':
            case 'auto_compaction_start':
                compacting = true;
                break;
            case 'manual_compaction_end':
            case 'auto_compaction_end':
                compacting = false;
                break;
            case 'prompt_result':
                if (event.agentInvoked !== false) return;
                prompt = false;
                answer = undefined;
                break;
            case 'turn_end':
                if (event.error || failed(event) || (message?.role === 'assistant' && failed(message))) error = true;
                return;
            case 'prompt_error':
            case 'agent_error':
            case 'turn_error':
            case 'model_error':
            case 'server_error':
            case 'internal_error':
            case 'rpc_frame_error':
            case 'error':
                error = true;
                prompt = false;
                break;
            case 'agent_end': {
                if (event.isTerminal === false) return;
                const last = message?.role === 'assistant' ? message : event.messages?.findLast(item => item.role === 'assistant');
                const success = last ? isAnswer(last) : answer ?? (prompt && !event.messages);
                if (success && !error && !compacting && !event.error && !failed(event) && typeof event.message !== 'string') {
                    reportCompletion(id, event.web);
                    checkCompact = !queued && !bash;
                }
                prompt = false;
                answer = undefined;
                followUp = false;
                if (id !== useChatStore.getState().chatId) void useChatsStore.getState().fetchChats();
                break;
            }
            default: return;
        }
        // A live lifecycle edge always wins over an older in-flight GET.
        metadata?.abort();
        metadata = undefined;
        updateBusy();
        if (checkCompact) {
            // Cancel the eligibility check if a new turn starts. Once compact
            // has been accepted, OMP owns it even if the selected chat changes.
            metadata = new AbortController();
            onIdle(metadata.signal);
        }
    }

    const disconnect = subscribeEvents({ kind: 'session', sessionId: id }, receive, () => {
        reconnect = true;
        metadata?.abort();
    });
    snapshot();
    return () => {
        disconnect();
        metadata?.abort();
    };
}

export function useChatCompletions() {
    const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set<string>());
    useEffect(() => {
        const unbind = bindCompletionSignals();
        const unbindQueues = bindDeferredQueues();
        const watchers = new Map<string, () => void>();
        const running = new Set<string>();
        const serverRunning = new Set<string>();
        const queued = new Set<string>();
        const checks = new Map<string, AbortSignal>();
        function emit() {
            setBusy(new Set([...running, ...serverRunning]));
        }
        function publish(id: string, value: boolean) {
            // A per-session terminal event is stronger than an older global
            // running snapshot; otherwise a stale snapshot can leave a spinner
            // visible forever after the answer has finished.
            if (!value) serverRunning.delete(id);
            if (running.has(id) === value) {
                emit();
                return;
            }
            if (value) running.add(id);
            else running.delete(id);
            emit();
        }
        function ensure(id: string) {
            if (watchers.has(id)) return;
            watchers.set(id, watchActivity(id, publish, async signal => {
                // OMP drops the session from runningSessionIds at agent_end.
                // Keep its subscription until the idle check finishes so a
                // list refresh cannot abort it, but a new prompt still can.
                checks.set(id, signal);
                await useChatStore.getState().checkAutoCompact(id, signal);
                if (checks.get(id) !== signal) return;
                checks.delete(id);
                if (watchers.has(id)) reconcile();
            }));
        }
        function reconcile() {
            const { chatId, running: active, pending } = useChatStore.getState();
            const loaded = new Set<string>();
            for (const chat of useChatsStore.getState().chats) if (chat.loaded) loaded.add(chat.id);
            if (chatId && (active || pending)) loaded.add(chatId);
            const keepBusy = new Set([...running, ...serverRunning, ...queued]);
            for (const [id, stop] of watchers) {
                // A sessions refresh can briefly omit a still-running background
                // chat. Keep its watcher until its lifecycle reports idle.
                if (shouldKeepActivityWatcher(id, loaded, keepBusy, checks.has(id))) continue;
                stop();
                watchers.delete(id);
                publish(id, false);
            }
            for (const id of new Set([...loaded, ...serverRunning, ...queued])) ensure(id);
            emit();
        }
        const unbindRunning = subscribeEvents({ kind: 'running' }, event => {
            if (event.type !== 'running' && event.type !== 'sessions-changed') return;
            if (event.runningSessionIds === undefined && event.runningSessions === undefined) return;
            serverRunning.clear();
            for (const id of activeSessionIds(event)) serverRunning.add(id);
            reconcile();
        }, error => console.warn('OMP: список работающих чатов недоступен', error));
        const unbindQueue = observeQueue(({ id, waiting }) => {
            if (waiting) queued.add(id);
            else queued.delete(id);
            reconcile();
        });
        reconcile();
        const list = useChatsStore.subscribe((state, old) => {
            if (state.chats !== old.chats) reconcile();
        });
        // Attach synchronously on creation/submission, before the chat appears
        // in /sessions. Changing the selected chat never drops a loaded watcher.
        const active = useChatStore.subscribe(({ chatId, pending, running }, old) => {
            if (chatId && (pending || running) && (chatId !== old.chatId || pending !== old.pending || running !== old.running)) {
                ensure(chatId);
                emit();
            }
        });
        return () => {
            active();
            list();
            unbindRunning();
            unbindQueue();
            unbind();
            unbindQueues();
            checks.clear();
            for (const stop of watchers.values()) stop();
        };
    }, []);
    return busy;
}
