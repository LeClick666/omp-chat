import { expect, test } from 'bun:test';
import { SubagentRoster } from '../src/shared/store/subagents';

const first = { id: '1-Layout', index: 0, parentToolCallId: 'a', status: 'started' } as const;
const second = { id: '2-Events', index: 0, parentToolCallId: 'b', status: 'started' } as const;

test('parallel batches reuse indexes without stealing another child’s activity', () => {
    const roster = new SubagentRoster();
    roster.update(first);
    roster.update(second);
    roster.update({ parentToolCallId: 'b', index: 0, progress: { status: 'running', currentTool: 'grep' } });
    roster.update({ id: first.id, event: { type: 'tool_execution_start', toolName: 'read', intent: 'Check the layout' } });
    expect(roster.rows.map(r => [r.id, r.phase, r.tool])).toEqual([
        [first.id, 'running', 'read'], [second.id, 'running', 'grep'],
    ]);
    roster.update({ id: first.id, event: { type: 'tool_execution_end' } });
    expect(roster.rows[0].tool).toBeUndefined();
    roster.update({ progress: { id: second.id, status: 'completed' } });
    expect(roster.rows.map(r => r.id)).toEqual([first.id]);
    roster.update({ ...first, status: 'aborted' });
    expect(roster.rows).toEqual([]);
});

test('a reconnect restores running children, prunes missed endings and preserves newer live events', async () => {
    const roster = new SubagentRoster();
    roster.update(first);
    roster.update(second);
    const restoring = roster.restore(async () => [
        { ...first, status: 'running', progress: { currentTool: 'bash' } },
        { id: '3-Tests', status: 'running', progress: { streaming: { kind: 'text' } } },
    ]);
    roster.update({ ...first, status: 'failed' });
    roster.update({ id: '4-Docs', status: 'started' });
    await restoring;
    expect(roster.rows.map(r => [r.id, r.phase])).toEqual([['4-Docs', 'started'], ['3-Tests', 'text']]);
    expect(roster.update({ progress: { id: first.id, status: 'running' } })).toBe('refresh');
    expect(roster.rows.map(r => r.id)).toEqual(['4-Docs', '3-Tests']);
});

test('a slow snapshot cannot roll back a newer step or restore an old session', async () => {
    const roster = new SubagentRoster();
    roster.update(first);
    const restoring = roster.restore(async () => [{ ...first, status: 'pending' }]);
    roster.update({ progress: { id: first.id, status: 'running', streaming: { kind: 'thinking' } } });
    await restoring;
    expect(roster.rows[0].phase).toBe('thinking');
    const previous = roster.restore(async () => [first]);
    roster.clear();
    roster.update(second);
    await previous;
    expect(roster.rows.map(r => r.id)).toEqual([second.id]);
});
