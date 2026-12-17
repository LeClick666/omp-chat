import { expect, test } from 'bun:test';
import type { OmpMessage, Snapshot, TodoPhase } from '../src/shared/services/omp';
import { appendHistory, type Entry, type ToolStep } from '../src/shared/store/streaming.store';
import { showWorkStep, TaskPlans } from '../src/shared/store/taskPlan';

const plan = (content: string, status: 'in_progress' | 'completed' = 'in_progress'): TodoPhase[] => [
    { name: 'Tasks', tasks: [{ content, status }] },
];
const user: OmpMessage = { role: 'user', content: 'Проверь проект' };
const call = (id: string, input: Record<string, unknown>, toolName = 'todo'): OmpMessage => ({
    role: 'assistant', content: [{ type: 'toolCall', toolName, toolCallId: id, input }],
});
const result = (toolCallId: string, toolName = 'todo'): OmpMessage => ({ role: 'toolResult', toolCallId, toolName });
const live = (id: string, phases: TodoPhase[]): ToolStep => ({
    kind: 'tool', status: 'complete', toolCallId: id, toolName: 'todo', result: { details: { phases } },
});
function history(messages: OmpMessage[], previous: Entry[] = []): Entry[] {
    const page: Snapshot = {
        mode: previous.length ? 'append' : 'replace', hasMore: false, live: null,
        cursor: { firstEntryId: null, lastEntryId: null },
        context: { messages, entryIds: messages.map((_, i) => `entry-${previous.length + i}`) },
    };
    return appendHistory(previous, page);
}

test('implicit OMP init survives empty live metadata, separate result pages and stripped details', () => {
    const board = new TaskPlans();
    const before = history([user, call('init', { list: [{ phase: 'Проверка', items: ['Сборка'] }] })]);
    board.restore(before, [], plan('Старое'));
    expect(board.current).toBeNull();
    const saved = history([result('init')], before);
    board.restore(saved, [], plan('Сборка', 'completed'));
    expect(board.current?.phases).toEqual(plan('Сборка', 'completed'));
    const reopened = new TaskPlans();
    reopened.restore(saved);
    expect(reopened.current?.phases).toEqual([{ name: 'Проверка', tasks: plan('Сборка')[0].tasks }]);
});

test('Cursor can complete before the call arrives. Stale history or agent state must not roll it back', () => {
    const board = new TaskPlans();
    const old = history([user, call('a', { op: 'init', items: ['Старое'] }), result('a')]);
    board.restore(old, plan('Старое'));
    board.beginPrompt();
    board.complete(live('b', plan('Новое')));
    board.restore(old, plan('Старое'));
    board.reconcile(plan('Старое'));
    expect(board.current?.phases).toEqual(plan('Новое'));
    const next = history([user, call('b', { todos: plan('Новое')[0].tasks }), result('b')], old);
    board.restore(next, [], plan('Новое'));
    board.complete(live('c', plan('Новое', 'completed')));
    board.restore(next, plan('Новое'));
    expect(board.current?.phases).toEqual(plan('Новое', 'completed'));
    const opened = new TaskPlans();
    opened.restore(next, plan('Новое', 'completed'));
    expect(opened.current?.phases).toEqual(plan('Новое', 'completed'));
});

test('a follow-up, view, failed write or progress on the old plan cannot open previous tasks', () => {
    const board = new TaskPlans();
    const phases = plan('Первый план');
    const first = history([user, call('1', { op: 'init', items: ['Первый план'] }), result('1')]);
    board.restore(first, phases);
    board.beginPrompt();
    board.restore(first, phases);
    expect(board.current).toBeNull();
    for (const args of [{ op: 'view' }, { todos: [] }, { op: 'done', task: 'Первый план' }]) {
        board.restore(history([user, call('2', args), result('2')], first), phases);
        expect(board.current).toBeNull();
    }
    const failed: ToolStep = { ...live('3', phases), status: 'error' };
    board.complete(failed);
    board.complete({ ...live('4', phases), result: { details: { phases, uncommitted: 'refused' } } });
    board.reconcile(phases);
    expect(board.current).toBeNull();
    expect(showWorkStep(failed)).toBe(true);
    expect(showWorkStep({ ...failed, toolName: 'read', status: 'complete' })).toBe(true);
    expect(showWorkStep({ kind: 'summary', text: 'Есть план' })).toBe(true);
});

test('confirmed result can stand alone, or retrieve its phases from agent state', () => {
    const board = new TaskPlans();
    board.restore(history([user, result('1')]));
    board.reconcile(plan('Протокол'));
    expect(board.current?.phases).toEqual(plan('Протокол'));
    board.restore(history([user, call('2', { items: ['Проверка'] })]), plan('Проверка'));
    expect(board.current?.phases).toEqual(plan('Проверка'));
    board.restore(history([user], history([user, result('1')])), plan('Протокол'));
    expect(board.current).toBeNull();
});

test('flat TodoWrite and update_plan are plans, never duplicate work rows', () => {
    for (const [name, args] of [
        ['TodoWrite', { todos: [{ content: 'Макет', status: 'completed' }] }],
        ['update_plan', { plan: [{ step: 'Макет', status: 'completed' }] }],
    ] as const) {
        const board = new TaskPlans();
        const entries = history([user, call('1', args, name), result('1', name)]);
        board.restore(entries);
        expect(board.current?.phases).toEqual(plan('Макет', 'completed'));
        expect(entries.flatMap(e => e.role === 'work' ? e.steps.filter(showWorkStep) : [])).toEqual([]);
    }
});

test('when a provider omits snapshots, append and progress keep earlier tasks and select the next one', () => {
    const board = new TaskPlans();
    board.restore(history([
        user, call('a', { op: 'init', items: ['A', 'B'] }), result('a'),
        call('b', { op: 'append', items: ['C'] }), result('b'),
        call('c', { op: 'done', task: ['A', 'B'] }), result('c'),
    ]));
    expect(board.current?.phases[0].tasks).toEqual([
        { content: 'A', status: 'completed' }, { content: 'B', status: 'completed' }, { content: 'C', status: 'in_progress' },
    ]);
});
