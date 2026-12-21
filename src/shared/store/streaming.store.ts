import type { Block, OmpMessage, RunningTool, Snapshot, ToolOutput, Update } from '@/shared/services/omp';

export type Attachment = { id: string; url: string };
export type MessageStats = {
    tokens?: number;
    duration?: number;
    timestamp?: number;
};
export type TurnStats = {
    promptTimestamp?: number;
    tokens: number;
};
export type ChatMessage = {
    id: string;
    role: 'user' | 'assistant';
    message: string;
    attachments: Attachment[];
    stats?: MessageStats;
};
export type ToolStep = RunningTool & {
    kind: 'tool';
    status: 'draft' | 'running' | 'recorded' | 'complete' | 'error';
    partialJson?: string;
    result?: ToolOutput;
};
export type WorkStep = ToolStep | { kind: 'summary'; text: string; duration?: number };
export type WorkGroup = { role: 'work'; id: string; steps: WorkStep[] };
export type Entry = ChatMessage | WorkGroup;
export type LiveReply = { message: ChatMessage | null; steps: WorkStep[]; startedAt: number };

function statsFor(source: OmpMessage): MessageStats | undefined {
    if (source.role !== 'assistant') return undefined;
    const duration = source.duration ?? (source.timestamp != null && source.completedAt != null
        ? source.completedAt - source.timestamp : undefined);
    const stats = { tokens: source.usage?.output, duration, timestamp: source.completedAt ?? source.timestamp };
    return stats.tokens != null || stats.duration != null || stats.timestamp != null ? stats : undefined;
}

export function toChatMessage(id: string, source: OmpMessage, override?: MessageStats | null): ChatMessage | null {
    const { role, content } = source;
    if (role !== 'user' && role !== 'assistant') return null;
    let message = typeof content === 'string' ? content : '';
    const attachments: Attachment[] = [];
    if (Array.isArray(content)) {
        for (const block of content) {
            if (block?.type === 'text') message += (message ? '\n\n' : '') + block.text;
            if (block?.type === 'image' && block.data) {
                attachments.push({ id: `${id}-${attachments.length}`, url: `data:${block.mimeType};base64,${block.data}` });
            }
        }
    }
    if (source.errorMessage) message += `\n\n${source.errorMessage}`;
    if (!message.trim() && !attachments.length) return null;
    const stats = override === undefined ? statsFor(source) : override ?? undefined;
    return { id, role, message, attachments, stats };
}
export function userMessageFromEvent(event: Pick<Update, 'message' | 'messageId'>, fallbackId: string): ChatMessage | null {
    const source = event.message;
    if (!source || typeof source !== 'object' || source.role !== 'user') return null;
    return toChatMessage(event.messageId ?? fallbackId, source);
}

function workStep(block: Block, streaming: boolean): WorkStep | undefined {
    if (block.type === 'toolCall') {
        const live = 'id' in block;
        return {
            kind: 'tool', status: streaming ? 'draft' : 'recorded',
            toolCallId: live ? block.id : block.toolCallId,
            toolName: live ? block.name : block.toolName,
            args: live ? block.arguments : block.input,
            partialJson: block.partialJson,
        };
    }
    // Only provider-published summaries are part of the visible transcript.
    if (block.type === 'thinking' && block.summary === true && block.thinking?.trim()) {
        return { kind: 'summary', text: block.thinking, duration: block.duration };
    }
}

function turnStatsFor(source: OmpMessage, turn: TurnStats): MessageStats | null | undefined {
    if (source.role !== 'assistant') return undefined;
    const hasToolCall = Array.isArray(source.content) && source.content.some(block => block?.type === 'toolCall');
    if (hasToolCall) return null;
    const duration = turn.promptTimestamp != null && source.completedAt != null
        ? Math.max(0, source.completedAt - turn.promptTimestamp)
        : source.duration ?? (source.timestamp != null && source.completedAt != null
            ? source.completedAt - source.timestamp : undefined);
    const stats = {
        tokens: turn.tokens > 0 ? turn.tokens : source.usage?.output,
        duration,
        timestamp: source.completedAt ?? source.timestamp,
    };
    return stats.tokens != null || stats.duration != null || stats.timestamp != null ? stats : undefined;
}

// Coalesce uninterrupted work into one disclosure. Result order need not match
// call order, and a call and its result can straddle two cursor pages.
export function appendHistory(previous: Entry[], { context, mode }: Snapshot, turn: TurnStats = { tokens: 0 }): Entry[] {
    if (mode === 'append' && !context.messages.length) return previous;
    if (mode === 'replace') {
        turn.promptTimestamp = undefined;
        turn.tokens = 0;
    }
    const items = mode === 'replace' ? [] : previous.slice();
    let current: WorkGroup | undefined;
    function stepsFor(id: string) {
        if (!current) {
            const last = items.at(-1);
            if (last?.role === 'work') {
                current = { ...last, steps: last.steps.slice() };
                items[items.length - 1] = current;
            } else {
                // One entry may contain both a summary before text and calls after it.
                current = { role: 'work', id: `work-${id}-${items.length}`, steps: [] };
                items.push(current);
            }
        }
        return current.steps;
    }
    for (const [i, source] of context.messages.entries()) {
        const id = context.entryIds[i];
        if (source.role === 'user') {
            turn.promptTimestamp = source.timestamp;
            turn.tokens = 0;
        } else if (source.role === 'assistant') {
            turn.tokens += source.usage?.output ?? 0;
        }
        if (source.role === 'toolResult' && source.toolCallId) {
            const steps = stepsFor(id);
            const index = steps.findLastIndex(s => s.kind === 'tool' && s.toolCallId === source.toolCallId);
            const call = steps[index];
            const result: ToolStep = {
                kind: 'tool', toolCallId: source.toolCallId, toolName: source.toolName ?? 'Инструмент',
                status: source.isError ? 'error' : 'complete', result: source,
            };
            if (call?.kind === 'tool') steps[index] = { ...result, toolName: call.toolName, args: call.args };
            else steps.push(result);
            continue;
        }
        const message = toChatMessage(id, source, turnStatsFor(source, turn));
        const blocks = source.role === 'assistant' && Array.isArray(source.content) ? source.content : [];
        let printed = false;
        for (const block of blocks) {
            if (message && !printed && (block.type === 'text' || block.type === 'image')) {
                items.push(message);
                current = undefined;
                printed = true;
            }
            const step = workStep(block, false);
            if (step) stepsFor(id).push(step);
        }
        if (message && !printed) {
            items.push(message);
            current = undefined;
        }
    }
    return items;
}

// A message_update can contain either a complete message or a delta for a
// single content block. The persisted transcript remains authoritative.
export class StreamingMessage {
    private id: string | null = null;
    private blocks: Block[] = [];
    private startedAt = 0;

    reset(id: string | null = null, message?: OmpMessage | null) {
        if (id && id !== this.id) this.startedAt = message?.timestamp ?? Date.now();
        this.id = id;
        const content = message?.content;
        this.blocks = Array.isArray(content) ? content : content ? [{ type: 'text', text: content }] : [];
    }

    apply(event: Update) {
        const id = event.messageId ?? 'stream';
        if (typeof event.message === 'object' && event.message.content !== undefined) {
            this.reset(id, event.message);
            return true;
        }
        const edit = event.assistantMessageEvent;
        if (!edit) return false;
        if (this.id !== id) this.reset(id);
        const { type, contentIndex: index, delta, content, block } = edit;
        const previous = this.blocks[index];
        switch (type) {
            case 'text_start':
                this.blocks[index] = block ?? { type: 'text', text: '' };
                break;
            case 'text_delta':
            case 'text_end': {
                const prior = previous?.type === 'text' ? previous.text : '';
                this.blocks[index] = { type: 'text', text: content ?? prior + (delta ?? '') };
                break;
            }
            case 'thinking_start':
            case 'thinking_delta':
            case 'thinking_end': {
                const summary = block ?? previous;
                if (summary?.type !== 'thinking' || summary.summary !== true) return false;
                this.blocks[index] = { ...summary, thinking: content ?? (summary.thinking ?? '') + (delta ?? '') };
                break;
            }
            case 'toolcall_start':
            case 'toolcall_end': {
                const call = edit.toolCall ?? block;
                if (call?.type !== 'toolCall') return false;
                this.blocks[index] = call;
                break;
            }
            case 'toolcall_delta':
                if (previous?.type !== 'toolCall' || !delta) return false;
                this.blocks[index] = { ...previous, partialJson: (previous.partialJson ?? '') + delta };
                break;
            default: return false;
        }
        return true;
    }

    current(): LiveReply | null {
        if (!this.id) return null;
        const message = toChatMessage(this.id, { role: 'assistant', content: this.blocks });
        const steps: WorkStep[] = [];
        for (const block of this.blocks) {
            if (!block) continue;
            const step = workStep(block, true);
            if (step) steps.push(step);
        }
        return message || steps.length ? { message, steps, startedAt: this.startedAt } : null;
    }
}
