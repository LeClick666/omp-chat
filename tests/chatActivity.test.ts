import { expect, test } from 'bun:test';
import type { AgentState } from '../src/shared/services/omp';
import { activeSessionIds, activityState, isChatWorking, shouldKeepActivityWatcher } from '../src/shared/utils/chatActivity';
const active: AgentState = {
    isStreaming: true, isPromptRunning: true, isCompacting: false, isBashRunning: false,
};

test('normalizes both agent snapshot response shapes', () => {
    expect(activityState(active)).toBe(active);
    expect(activityState({ state: active })).toBe(active);
});
test('merges running session ids and running session records', () => {
    expect([...activeSessionIds({
        runningSessionIds: ['chat-1'],
        runningSessions: [{ id: 'chat-2' }, { id: 'chat-1' }],
    })]).toEqual(['chat-1', 'chat-2']);
});

test('keeps a busy background watcher when a sessions refresh omits its chat', () => {
    const id = 'chat-1';
    expect(shouldKeepActivityWatcher(id, new Set(), new Set([id]), false)).toBe(true);
    expect(shouldKeepActivityWatcher(id, new Set([id]), new Set(), false)).toBe(true);
    expect(shouldKeepActivityWatcher(id, new Set(), new Set(), true)).toBe(true);
    expect(shouldKeepActivityWatcher(id, new Set(), new Set(), false)).toBe(false);
});
test('shows a running session immediately while its watcher catches up', () => {
    expect(isChatWorking('chat-2', true, new Set(), 'chat-1', false)).toBe(true);
    expect(isChatWorking('chat-2', false, new Set(['chat-2']), 'chat-1', false)).toBe(true);
    expect(isChatWorking('chat-2', false, new Set(), 'chat-2', true)).toBe(true);
    expect(isChatWorking('chat-2', false, new Set(), 'chat-1', true)).toBe(false);
});
