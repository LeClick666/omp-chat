import { subscribeEvents } from '@/shared/hooks/useAskSSE';
import { agent, errorText, request, type AgentState } from '@/shared/services/omp';
import { shouldCompact } from './autoCompact';
import { useUIStore } from './ui.store';
import { canStartPrompt, deliverNext, type NextPrompt } from './nextPrompt';
import { deferredSessions, lockDelivery, lockQueue, queueEditReserved, savedQueue, saveQueue } from './queueStorage';

// Keep prompt bodies and attachments in IndexedDB, not in cross-tab events.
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

async function inspectTurn(id: string, allowCompact: boolean) {
    const state = await readAgent(id);
    if (allowCompact && canStartPrompt(state) && shouldCompact(state, useUIStore.getState().autoCompact, true)) {
        const { data } = await agent<{ subagents: { id: string }[] }>(id, { type: 'get_subagents' });
        if (!data.subagents.length) {
            const fresh = await readAgent(id);
            return { state: fresh, compact: shouldCompact(fresh, useUIStore.getState().autoCompact, true) };
        }
    }
    return { state, compact: false };
}

export async function discardQueue(id: string) {
    await lockQueue(id, () => saveQueue(id, { next: null, edit: null }));
    queueUpdated(id, null);
}

// A held queue follows its own chat, not the current route. Share the existing
// SSE connection with the sidebar, including after reload and across tabs.
export function bindDeferredQueues() {
    const watched = new Map<string, () => void>();
    let closed = false;
    const warn = (error: unknown) => console.warn('OMP: отложенная очередь недоступна', errorText(error));
    function stop(id: string) {
        watched.get(id)?.();
        watched.delete(id);
    }
    async function advance(id: string, allowCompact: boolean) {
        if (closed || !watched.has(id) || queueEditReserved(id)) return;
        const { state, compact } = await inspectTurn(id, allowCompact);
        if (!canStartPrompt(state)) return;
        const shouldRunCompact = await lockQueue(id, async () => {
            const saved = await savedQueue(id);
            if (closed || queueEditReserved(id) || saved.edit) return;
            const { next } = saved;
            if (!next?.items.length || next.error) return stop(id);
            if (compact) return true;
            const result = await deliverNext(next, state, command => agent(id, command), async sending => {
                if (!sending) queueUpdated(id, next, true);
                await saveQueue(id, { sending });
            }, saved.edit);
            if (result === undefined) return;
            try {
                await saveQueue(id, { next: result });
            } finally {
                queueUpdated(id, result);
            }
        });
        if (!shouldRunCompact || closed || queueEditReserved(id)) return;
        // Hold only the delivery lock during the long request. Never write
        // the pre-compact snapshot back over prompts appended in the meantime.
        try {
            await agent(id, { type: 'compact' });
        } catch (error) {
            console.warn('OMP: не удалось выполнить автокомпакт перед очередью', errorText(error));
        }
        await advance(id, false);
    }
    function check(id: string) {
        if (!watched.has(id)) {
            watched.set(id, subscribeEvents({ kind: 'session', sessionId: id }, event => {
                if (event.type === 'connected' || event.type === 'session_settled' || event.type === 'prompt_result' ||
                    (event.type === 'agent_end' && event.isTerminal !== false) || event.type === 'manual_compaction_end' ||
                    event.type === 'auto_compaction_end' || event.type === 'manual_compaction_error' ||
                    event.type === 'auto_compaction_error' || event.type === 'bash_execution_end') check(id);
            }, warn));
        }
        void lockDelivery(id, () => advance(id, true)).catch(warn);
    }
    const unbind = observeQueue(({ id, waiting, delivering }) => {
        if (!waiting) stop(id);
        else if (!delivering) check(id);
    });
    void deferredSessions().then(async ids => {
        for (const id of ids) {
            if (closed) return;
            const saved = await savedQueue(id);
            if (!closed && saved.next?.items.length && !saved.next.error) queueUpdated(id, saved.next);
        }
    }, warn);
    return () => {
        closed = true;
        unbind();
        for (const id of watched.keys()) stop(id);
    };
}
