import { subscribeEvents } from '@/shared/hooks/useAskSSE';
import { agent, errorText, request, type AgentState } from '@/shared/services/omp';
import { shouldCompact } from './autoCompact';
import { useUIStore } from './ui.store';
import { deliverNext, type NextPrompt } from './nextPrompt';
import { deferredSessions, lockQueue, queueEditReserved, savedQueue, saveQueue } from './queueStorage';

// A server follow_up may start before agent_end reaches the browser. Only when
// a user changes the next turn, keep that queue here until the agent is idle.
type Change = { id: string; waiting: boolean; delivering?: boolean };
const channel = new BroadcastChannel('omp:queue-changes');
const observers = new Set<(change: Change) => void>();
function receive(change: Change) {
    for (const observe of observers) observe(change);
}
channel.onmessage = event => receive(event.data);

export function observeQueue(observe: (change: Change) => void) {
    observers.add(observe);
    return () => observers.delete(observe);
}

export function queueUpdated(id: string, next: NextPrompt | null, delivering = false) {
    const change = { id, waiting: !!next?.items.length && !next.error, delivering };
    channel.postMessage(change);
    receive(change);
}

export async function readAgent(id: string, signal?: AbortSignal) {
    const { state, recovered } = await request<{ state?: AgentState; recovered?: boolean }>(
        `agent/${encodeURIComponent(id)}?systemPrompt=0`, 'GET', undefined, signal);
    if (recovered) throw new Error('OMP не ответил. Проверьте состояние чата.');
    return state;
}

// A queued turn can be held locally while the current answer settles. Compact
// before handing its first prompt to OMP, then let the compaction-end event
// re-enter the queue check.
async function prepareNextPrompt(id: string, state: AgentState | undefined, onCompactStart: () => void) {
    if (!shouldCompact(state, useUIStore.getState().autoCompact, true)) return true;
    try {
        const { data } = await agent<{ subagents: { id: string }[] }>(id, { type: 'get_subagents' });
        if (data.subagents.length) return true;
        const fresh = await readAgent(id);
        if (!shouldCompact(fresh, useUIStore.getState().autoCompact, true)) return true;
        onCompactStart();
        await agent(id, { type: 'compact' });
        return false;
    } catch (error) {
        console.warn('OMP: не удалось выполнить автокомпакт перед очередью', errorText(error));
        return true;
    }
}

export async function discardQueue(id: string) {
    await lockQueue(id, () => saveQueue(id, { next: null, edit: null }));
    queueUpdated(id, null);
}

// A held queue follows its own chat, not the current route. Share the existing
// SSE connection with the sidebar, including after reload and across tabs.
export function bindDeferredQueues() {
    const watched = new Map<string, () => void>();
    const compacting = new Set<string>();
    let closed = false;
    const warn = (error: unknown) => console.warn('OMP: отложенная очередь недоступна', errorText(error));
    function stop(id: string) {
        watched.get(id)?.();
        watched.delete(id);
    }
    function check(id: string) {
        void lockQueue(id, async () => {
            if (closed || queueEditReserved(id)) return;
            const saved = await savedQueue(id);
            if (queueEditReserved(id) || saved.edit) return;
            const { next } = saved;
            if (!next?.items.length || next.error) return stop(id);
            if (!watched.has(id)) {
                watched.set(id, subscribeEvents({ kind: 'session', sessionId: id }, event => {
                    if (event.type === 'manual_compaction_end' || event.type === 'auto_compaction_end' ||
                        event.type === 'manual_compaction_error' || event.type === 'auto_compaction_error') compacting.delete(id);
                    if (event.type === 'connected' || event.type === 'session_settled' || event.type === 'prompt_result' ||
                        (event.type === 'agent_end' && event.isTerminal !== false) || event.type === 'manual_compaction_end' ||
                        event.type === 'auto_compaction_end' || event.type === 'manual_compaction_error' ||
                        event.type === 'auto_compaction_error' || event.type === 'bash_execution_end') check(id);
                }, warn));
            }
            const state = await readAgent(id);
            if (closed || queueEditReserved(id)) return;
            const result = await deliverNext(next, state, command => agent(id, command), async sending => {
                if (!sending) queueUpdated(id, next, true);
                await saveQueue(id, { sending });
            }, saved.edit, async () => {
                if (closed || queueEditReserved(id) || compacting.has(id)) return false;
                const ready = await prepareNextPrompt(id, state, () => compacting.add(id));
                if (ready) compacting.delete(id);
                return ready;
            });
            if (result === undefined) return;
            try {
                await saveQueue(id, { next: result });
            } finally {
                queueUpdated(id, result);
            }
        }).catch(warn);
    }
    const unbind = observeQueue(({ id, waiting, delivering }) => {
        if (!waiting) stop(id);
        else if (!delivering) check(id);
    });
    void deferredSessions().then(async ids => {
        for (const id of ids) {
            if (closed) return;
            const saved = await savedQueue(id);
            if (saved.next?.items.length && !saved.next.error) queueUpdated(id, saved.next);
            check(id);
        }
    }, warn);
    return () => {
        closed = true;
        compacting.clear();
        unbind();
        for (const id of watched.keys()) stop(id);
    };
}
