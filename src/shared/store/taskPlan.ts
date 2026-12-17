import type { TodoPhase } from '@/shared/services/omp';
import type { Entry, ToolStep, WorkStep } from './streaming.store';

export type TaskPlan = { id: string; phases: TodoPhase[] };
type Selection = TaskPlan & { lastCall?: string };
type Todo = TodoPhase['tasks'][number];

export const todoTool = /^(?:todo|todo_?write|write_todos|update_todos|update_plan)$/i;

export function showWorkStep(step: WorkStep) {
    // Keep failed calls available for diagnosis, including rejected writes.
    return step.kind !== 'tool' || !todoTool.test(step.toolName) || step.status === 'error' || !!step.result?.details?.uncommitted;
}

function tasks(items: unknown): Todo[] {
    if (!Array.isArray(items)) return [];
    const result: Todo[] = [];
    for (const item of items) {
        const content = typeof item === 'string' ? item : item?.content ?? item?.step;
        if (typeof content !== 'string' || !content.trim()) continue;
        const status = item.status;
        result.push({ content, status: status === 'completed' || status === 'in_progress' || status === 'blocked'
            || status === 'cancelled' || status === 'abandoned' ? status : 'pending' });
    }
    return result;
}

function hasTasks(phases?: TodoPhase[]): phases is TodoPhase[] {
    return Array.isArray(phases) && phases.some(phase => phase.tasks.length > 0);
}

// A snapshot belongs to the session, not necessarily this prompt. Don't
// replace a freshly received list with a different plan from a slow reader.
function matches(current: TodoPhase[], snapshot?: TodoPhase[]): snapshot is TodoPhase[] {
    if (!hasTasks(snapshot)) return false;
    return current.every(phase => phase.tasks.every(task =>
        snapshot.some(group => group.tasks.some(item => item.content === task.content))));
}

// Some providers keep the tool inputs but omit result metadata. Replay only
// successful writes; never infer a plan from assistant prose or tool output text.
function fromArgs(previous: TodoPhase[], args: ToolStep['args'], op: unknown): TodoPhase[] {
    if (!args) return previous;
    if (Array.isArray(args.todos) || Array.isArray(args.plan)) {
        return [{ name: 'Tasks', tasks: tasks(args.todos ?? args.plan) }];
    }
    let phases: TodoPhase[];
    if (op === 'init' || (Array.isArray(args.list) && args.list.length) || (!op && args.items && !args.phase)) {
        const groups = Array.isArray(args.list) && args.list.length ? args.list : [args];
        phases = groups.map(group => ({
            name: typeof group?.phase === 'string' ? group.phase : 'Tasks', tasks: tasks(group?.items),
        }));
    } else {
        if (!op && !args.items) return previous;
        phases = previous.map(phase => ({ name: phase.name, tasks: phase.tasks.map(task => ({ ...task })) }));
        if (op === 'append' || (!op && args.phase && args.items)) {
            const active = phases.find(phase => phase.tasks.some(task => task.status === 'in_progress'));
            const name = typeof args.phase === 'string' ? args.phase : (active ?? phases.at(-1))?.name ?? 'Tasks';
            const phase = phases.find(phase => phase.name === name);
            const added = tasks(args.items);
            if (phase) phase.tasks.push(...added);
            else phases.push({ name, tasks: added });
        } else {
            const targets = args.task ?? args.items;
            const names = Array.isArray(targets) ? targets : typeof targets === 'string' ? [targets] : [];
            // Some sessions start at a progress update. Only a successful call
            // can supply task names when the original list is missing.
            if (op === 'start' || op === 'done' || op === 'drop') {
                const missing = names.filter(name => !phases.some(group => group.tasks.some(task => task.content === name)));
                if (missing.length) {
                    const name = typeof args.phase === 'string' ? args.phase : 'Tasks';
                    const group = phases.find(phase => phase.name === name);
                    if (group) group.tasks.push(...tasks(missing));
                    else phases.push({ name, tasks: tasks(missing) });
                }
            }
            for (const phase of phases) {
                const match = (task: Todo) => names.length ? names.includes(task.content) : !args.phase || args.phase === phase.name;
                if (op === 'rm') phase.tasks = phase.tasks.filter(task => !match(task));
                else for (const task of phase.tasks) {
                    if (op === 'start' && task.status === 'in_progress') task.status = 'pending';
                    if (!match(task)) continue;
                    if (op === 'start') task.status = 'in_progress';
                    if (op === 'done') task.status = 'completed';
                    if (op === 'drop') task.status = 'abandoned';
                }
            }
        }
    }
    const ordered = phases.flatMap(phase => phase.tasks);
    if (!ordered.some(task => task.status === 'in_progress')) {
        const next = ordered.find(task => task.status === 'pending');
        if (next) next.status = 'in_progress';
    }
    return phases;
}

function apply(current: Selection | null, tool: ToolStep, previous?: TodoPhase[], snapshot?: TodoPhase[]): Selection | null {
    if (tool.status !== 'complete' && tool.status !== 'recorded') return current;
    const details = tool.result?.details;
    const op = details?.op ?? tool.args?.op;
    if (details?.uncommitted || op === 'view' || tool.result?.isError) return current;
    if (tool.status === 'recorded' && current) return current;
    // Cursor echoes read_todos as a call with an empty todos array.
    if (!op && Array.isArray(tool.args?.todos) && !tool.args.todos.length && !details?.phases) return current;
    const phases = details?.phases ?? fromArgs(current?.phases ?? [], tool.args, op);
    if (!hasTasks(phases) && (details?.phases || op === 'rm')) return null;
    if (!current && !details?.phases && (op === 'start' || op === 'done' || op === 'drop')
        && hasTasks(phases) && matches(phases, previous)) return null;
    // Without a result, named tasks need confirmation. An opaque call can
    // only reserve a place for a fresh snapshot; it cannot show a task itself.
    if (tool.status === 'recorded' && hasTasks(phases) && !matches(phases, snapshot)) return current;
    return { id: current?.id ?? tool.toolCallId, lastCall: tool.toolCallId, phases };
}

function replay(messages: Entry[], start: number, end: number, previous?: TodoPhase[], snapshot?: TodoPhase[], pending?: string) {
    let saved: Selection | null = null;
    let sawTodo = false;
    for (let i = start; i < end; i++) {
        const group = messages[i];
        if (group.role !== 'work') continue;
        for (const step of group.steps) {
            if (step.kind !== 'tool' || !todoTool.test(step.toolName)) continue;
            sawTodo = true;
            if (step.toolCallId === pending && step.status === 'complete') pending = undefined;
            saved = apply(saved, step, previous, snapshot);
        }
    }
    return { saved, sawTodo, pending };
}

// On a cold reconnect replay the last prompt with tasks, including appends.
// The session snapshot may already belong to the new prompt.
function priorPhases(messages: Entry[], user: number) {
    let found = false;
    let first = true;
    for (let i = user - 1; i >= 0; i--) {
        const entry = messages[i];
        if (entry.role === 'user') {
            first = false;
            if (found) {
                const earlier = replay(messages, i + 1, user).saved?.phases;
                return hasTasks(earlier) ? earlier : undefined;
            }
        } else if (entry.role === 'work') {
            found ||= entry.steps.some(step => step.kind === 'tool' && todoTool.test(step.toolName));
        }
    }
    // With no earlier prompt even the first snapshot is unambiguous.
    return first ? [] : undefined;
}

// OMP can publish just the session's phases, with no init call. Compare
// those with the previous prompt before attributing them to this one.
export class TaskPlans {
    private userId?: string;
    private waitingForUser = false;
    private pendingCall?: string;
    private selection: Selection | null = null;
    private previous?: TodoPhase[];
    private allowSnapshot = false;

    get current(): TaskPlan | null {
        return hasTasks(this.selection?.phases) ? this.selection : null;
    }

    beginPrompt() {
        if (this.userId && !this.waitingForUser) this.previous = this.current?.phases ?? this.previous ?? [];
        this.allowSnapshot = false;
        this.waitingForUser = true;
        this.pendingCall = undefined;
        this.selection = null;
    }

    complete(tool: ToolStep) {
        if (!todoTool.test(tool.toolName)) return false;
        const next = apply(this.selection, tool, this.previous);
        if (next === this.selection) return false;
        this.selection = next;
        this.pendingCall = tool.toolCallId;
        return true;
    }

    restore(messages: Entry[], live?: TodoPhase[], stored?: TodoPhase[]) {
        const user = messages.findLastIndex(entry => entry.role === 'user');
        const id = messages[user]?.id;
        if (this.waitingForUser && id === this.userId) {
            // The new live plan can arrive before OMP persists the user message.
            if (this.previous && hasTasks(live) && !matches(live, this.previous)) {
                this.allowSnapshot = true;
                this.reconcile(live);
            }
            return;
        }
        // A missed prompt boundary can also mean the history was replaced.
        // In that case recover the baseline from the incoming history.
        const missedPrompt = !this.waitingForUser && this.userId !== undefined && id !== this.userId;
        if (missedPrompt) this.beginPrompt();
        if ((!this.userId || missedPrompt) && user >= 0) this.previous = priorPhases(messages, user);
        this.userId = id;
        this.waitingForUser = false;
        if (user < 0) return;

        const snapshot = hasTasks(live) ? live : stored;
        const { saved, sawTodo, pending } = replay(messages, user + 1, messages.length, this.previous, snapshot, this.pendingCall);
        this.allowSnapshot = !sawTodo;
        this.pendingCall = pending;
        // A provider can publish tool_execution_end before even the call block.
        // An older history page must not roll that result back.
        if (this.pendingCall) {
            if (!this.current) this.reconcile(snapshot);
            return;
        }
        if (saved && saved.lastCall === this.selection?.lastCall && this.current) saved.phases = this.current.phases;
        if (saved || this.selection?.lastCall) this.selection = saved;
        // On a cold reopen in a later prompt, the first unclaimed snapshot
        // may be stale. Subsequent changes, or a new live list, are evidence.
        if (this.allowSnapshot && !this.previous) this.previous = hasTasks(stored) ? stored : live;
        if (!this.reconcile(live)) this.reconcile(stored);
    }

    reconcile(phases?: TodoPhase[]) {
        if (!hasTasks(phases) || (this.pendingCall && this.current)) return false;
        if (!this.selection) {
            if (!this.allowSnapshot || !this.userId) return false;
            this.previous ??= phases;
            // A prior start/done may name only one task of a larger retained list.
            if (hasTasks(this.previous) && (matches(phases, this.previous) || matches(this.previous, phases))) return false;
            this.selection = { id: this.userId, phases };
        } else {
            if (!hasTasks(this.selection.phases) && matches(phases, this.previous)) return false;
            if (!matches(this.selection.phases, phases)) return false;
            this.selection = { ...this.selection, phases };
        }
        return true;
    }
}
