import { create } from 'zustand';
import { agent } from '@/shared/services/omp';

type Option = { label: string; description?: string; preview?: string };
type Question = { id: string; question: string; options: Option[]; multi?: boolean; recommended?: number };
type Options = { secret?: boolean; selectionMarker?: 'checkbox' | 'radio'; checkedIndices?: number[]; markableCount?: number };
export type AskRequest = { type: 'ui_request'; id: string | number; expiresAt?: number } & (
    | { method: 'formDialog'; args: [string, Options?] }
    | { method: 'askDialog'; args: [Question[], Options?] }
    | { method: 'select'; args: [string, (string | Option)[], Options?] }
    | { method: 'input' | 'editor'; args: [string, string?, Options?] }
);

type Pending = { request: AskRequest; timer?: number };
// The session subscription outlives the selected chat. OMP replays unanswered
// questions on subscribe, not in the transcript or agent state snapshots.
export const useAskStore = create<ReadonlyMap<string, Pending[]>>(() => new Map());

export function endAsk(session: string, id?: AskRequest['id']) {
    const state = useAskStore.getState();
    const pending = state.get(session);
    if (!pending) return;
    const keep = pending.filter(item => {
        if (id !== undefined && item.request.id !== id) return true;
        clearTimeout(item.timer);
        return false;
    });
    if (keep.length === pending.length) return;
    const next = new Map(state);
    if (keep.length) next.set(session, keep);
    else next.delete(session);
    useAskStore.setState(next, true);
}

export function receiveAsk(session: string, request: AskRequest) {
    if (!['formDialog', 'askDialog', 'select', 'input', 'editor'].includes(request.method)) return;
    const state = useAskStore.getState();
    const pending = state.get(session) ?? [];
    if (pending.some(item => item.request.id === request.id)) return;
    const item: Pending = { request };
    if (request.expiresAt !== undefined) {
        const remaining = request.expiresAt - Date.now();
        if (remaining <= 0) return;
        item.timer = window.setTimeout(() => endAsk(session, request.id), remaining);
    }
    useAskStore.setState(new Map(state).set(session, [...pending, item]), true);
}

export async function answerAsk(session: string, request: AskRequest, value?: unknown) {
    const current = () => useAskStore.getState().get(session)?.[0]?.request === request;
    if (!current()) return;
    await agent(session, { type: 'ui_response', id: request.id, value });
    if (current()) endAsk(session, request.id);
}
