import type { AgentState } from '@/shared/services/omp';

export function activityState(response: AgentState | { state?: AgentState }): AgentState | undefined {
    if ('state' in response) return response.state;
    return 'isStreaming' in response ? response : undefined;
}

export function activeSessionIds(source: {
    runningSessionIds?: readonly string[];
    runningSessions?: ReadonlyArray<{ id: string }>;
}) {
    const ids = new Set(source.runningSessionIds ?? []);
    for (const session of source.runningSessions ?? []) ids.add(session.id);
    return ids;
}

export function shouldKeepActivityWatcher(id: string, loaded: ReadonlySet<string>, running: ReadonlySet<string>, checking: boolean) {
    return loaded.has(id) || running.has(id) || checking;
}

export function isChatWorking(
    id: string, loaded: boolean, busy: ReadonlySet<string>, activeId: string | null, activeRunning: boolean,
) {
    return loaded || busy.has(id) || (id === activeId && activeRunning);
}
