import type { SubagentPayload } from '@/shared/services/omp';

// Keep only the fields displayed in the composer, never child messages, tool
// arguments, or the (potentially large) recursive progress payload.
export type LiveSubagent = {
    id: string;
    parentToolCallId?: string;
    index?: number;
    agent?: string;
    description?: string;
    phase: 'started' | 'pending' | 'running' | 'thinking' | 'text' | 'call' | 'retry';
    tool?: string;
    intent?: string;
    model?: string;
    seconds?: number;
    percent?: number;
};

export class SubagentRoster {
    private readonly active = new Map<string, LiveSubagent>();
    private changed?: Set<string>;

    get rows() { return Array.from(this.active.values()); }
    get size() { return this.active.size; }

    clear() {
        this.changed = undefined;
        this.active.clear();
    }

    // A snapshot only contains live children. A child can start, finish, or
    // report a newer action while get_subagents is still on the wire.
    async restore(read: () => Promise<SubagentPayload[]>) {
        const changed = this.changed = new Set<string>();
        try {
            const rows = await read();
            if (this.changed !== changed) return false;
            const incoming = new Set(rows.map(row => row.id));
            let updated = false;
            for (const id of this.active.keys()) {
                if (!changed.has(id) && !incoming.has(id)) {
                    this.active.delete(id);
                    updated = true;
                }
            }
            for (const row of rows) {
                if (row.id && !changed.has(row.id) && this.update(row) === true) updated = true;
            }
            return updated;
        } finally {
            if (this.changed === changed) this.changed = undefined;
        }
    }

    update(payload: SubagentPayload): boolean | 'refresh' {
        const { progress, event, parentToolCallId } = payload;
        const index = payload.index ?? progress?.index;
        let id = payload.id ?? progress?.id;
        if (!id && parentToolCallId && index !== undefined) {
            for (const row of this.active.values()) {
                if (row.parentToolCallId === parentToolCallId && row.index === index) {
                    id = row.id;
                    break;
                }
            }
        }
        if (!id) return false;
        const previous = this.active.get(id);
        if (previous?.parentToolCallId && parentToolCallId && previous.parentToolCallId !== parentToolCallId) return false;
        if (event) {
            if (!previous) return false;
            if (event.type === 'tool_execution_start') {
                this.active.set(id, { ...previous, phase: 'running', tool: event.toolName, intent: event.intent });
            } else if (event.type === 'tool_execution_end' && previous.tool) {
                this.active.set(id, { ...previous, tool: undefined, intent: undefined });
            } else return false;
            this.changed?.add(id);
            return true;
        }

        const status = payload.status ?? progress?.status;
        if (status === 'completed' || status === 'failed' || status === 'aborted') {
            this.changed?.add(id);
            return this.active.delete(id);
        }
        if (status !== 'started' && status !== 'pending' && status !== 'running') return false;
        // A late progress frame must not resurrect a finished child. Consult
        // the live registry if the corresponding start frame was missed.
        if (!previous && !payload.status) return this.changed ? false : 'refresh';
        if (previous && status === 'started') return false;
        const tool = progress?.currentTool;
        this.changed?.add(id);
        this.active.set(id, {
            id, index: index ?? previous?.index,
            parentToolCallId: parentToolCallId ?? previous?.parentToolCallId,
            agent: payload.agent ?? progress?.agent ?? previous?.agent,
            description: progress?.description || payload.description || previous?.description,
            phase: status !== 'running' ? status : progress?.retryState ? 'retry'
                : tool ? 'running' : progress?.streaming?.kind ?? 'running',
            tool: tool || progress?.streaming?.tool,
            intent: progress?.stage || progress?.lastIntent,
            model: progress?.resolvedModelIdentity ?? progress?.resolvedModel ?? previous?.model,
            seconds: progress?.durationMs != null ? Math.floor(progress.durationMs / 1000) : previous?.seconds,
            percent: progress?.completionPercent ?? previous?.percent,
        });
        return true;
    }
}
