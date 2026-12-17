import type { TodoPhase } from '@/shared/services/omp';
import type { Entry, ToolStep, WorkStep } from './streaming.store';

export type TaskPlan = { id: string; phases: TodoPhase[] };
type Selection = TaskPlan & { lastCall: string };
type Todo = TodoPhase['tasks'][number];

const todoTool = /^(?:todo|todo_?write|write_todos|update_todos|update_plan)$/i;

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
    if (op === 'init' || (!op && (args.list || (args.items && !args.phase)))) {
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

function apply(current: Selection | null, tool: ToolStep, snapshot?: TodoPhase[]): Selection | null {
    if (!todoTool.test(tool.toolName) || (tool.status !== 'complete' && tool.status !== 'recorded')) return current;
    const details = tool.result?.details;
    const op = details?.op ?? tool.args?.op;
    if (details?.uncommitted || op === 'view' || tool.result?.isError) return current;
    if (!current && op && op !== 'init' && op !== 'append') return null;
    if (tool.status === 'recorded' && current) return current;
    // Cursor echoes read_todos as a call with an empty todos array.
    if (!op && Array.isArray(tool.args?.todos) && !tool.args.todos.length && !details?.phases) return current;
    const phases = details?.phases ?? fromArgs(current?.phases ?? [], tool.args, op);
    if (!hasTasks(phases) && (details?.phases || op === 'rm')) return null;
    // A provider can commit the plan without storing a separate toolResult.
    // In that case the requested tasks must appear in the server's snapshot.
    if (tool.status === 'recorded' && (!hasTasks(phases) || !matches(phases, snapshot))) return current;
    return { id: current?.id ?? tool.toolCallId, lastCall: tool.toolCallId, phases };
}

// OMP keeps the last plan in session-wide metadata, even on an unrelated
// prompt. A successful write in this prompt owns the panel, not that metadata.
export class TaskPlans {
    private userId?: string;
    private waitingForUser = false;
    private pendingCall?: string;
    private selection: Selection | null = null;

    get current(): TaskPlan | null {
        return hasTasks(this.selection?.phases) ? this.selection : null;
    }

    beginPrompt() {
        this.waitingForUser = true;
        this.pendingCall = undefined;
        this.selection = null;
    }

    complete(tool: ToolStep) {
        const next = apply(this.selection, tool);
        if (next === this.selection) return false;
        this.selection = next;
        this.pendingCall = tool.toolCallId;
        return true;
    }

    restore(messages: Entry[], live?: TodoPhase[], stored?: TodoPhase[]) {
        const user = messages.findLastIndex(entry => entry.role === 'user');
        const id = messages[user]?.id;
        if (this.waitingForUser && id === this.userId) return;
        if (!this.waitingForUser && this.userId !== undefined && id !== this.userId) this.beginPrompt();
        this.userId = id;
        this.waitingForUser = false;
        if (user < 0) return;

        const snapshot = hasTasks(live) ? live : stored;
        let saved: Selection | null = null;
        for (let i = user + 1; i < messages.length; i++) {
            const group = messages[i];
            if (group.role !== 'work') continue;
            for (const step of group.steps) {
                if (step.kind !== 'tool') continue;
                if (step.toolCallId === this.pendingCall && step.status === 'complete') this.pendingCall = undefined;
                saved = apply(saved, step, snapshot);
            }
        }
        // A provider can publish tool_execution_end before even the call block.
        // An older history page must not roll that result back.
        if (this.pendingCall) {
            if (!this.current) this.reconcile(snapshot);
            return;
        }
        if (saved && saved.lastCall === this.selection?.lastCall && hasTasks(this.selection.phases)) {
            saved.phases = this.selection.phases;
        }
        this.selection = saved;
        if (saved && !this.reconcile(live)) this.reconcile(stored);
    }

    reconcile(phases?: TodoPhase[]) {
        if (!this.selection || (this.pendingCall && this.current) || !matches(this.selection.phases, phases)) return false;
        this.selection = { ...this.selection, phases };
        return true;
    }
}
