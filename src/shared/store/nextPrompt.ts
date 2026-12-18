import type { AgentState, Model, Models } from '@/shared/services/omp';
import type { QueueEdit, QueuedPrompt } from './queueEdit';

export type PromptChoice = { model?: Model; thinkingLevel?: string };
export type NextPrompt = PromptChoice & { items: QueuedPrompt[]; error?: string };

// Keep the runtime model in the transcript: context size, provider limits and
// usage still belong to the answer being generated, not the next selection.
export function selectNext(
    current: { model: Model | null; thinkingLevel: string; models: Models | null; next: NextPrompt | null },
    pick: PromptChoice,
): PromptChoice {
    const active = current.model ?? current.models?.defaultModel;
    const model = pick.model ?? current.next?.model ?? active;
    const changed = model && (model.provider !== active?.provider || model.modelId !== active?.modelId);
    let level = pick.thinkingLevel ?? (current.next?.thinkingLevel || current.thinkingLevel);
    if (changed) {
        const option = current.models?.modelList.find(m => m.provider === model.provider && m.id === model.modelId);
        if (!option?.thinkingLevels.includes(level)) level = '';
    }
    return {
        model: changed ? model : undefined,
        thinkingLevel: changed || level !== current.thinkingLevel ? level : undefined,
    };
}

export function canStartPrompt(state?: AgentState) {
    return !state?.isPromptRunning && !state?.isStreaming && !state?.isCompacting && !state?.isBashRunning &&
        !state?.queuedMessageCount && !state?.queuedMessages?.followUp.length && !state?.queuedMessages?.steering?.length;
}

type Send = (command: { type: string; [key: string]: unknown }) => Promise<unknown>;
type Prepare = () => Promise<boolean>;

export async function applyChoice(choice: PromptChoice, send: Send) {
    // OMP Web does not forward thinkingLevel on set_model. Changing the model
    // can also restore that model's default, so send the effort second.
    if (choice.model) await send({ type: 'set_model', ...choice.model });
    if (choice.thinkingLevel) await send({ type: 'set_thinking_level', level: choice.thinkingLevel });
}

// The first message starts a new turn. Keep the remaining items behind the
// local cursor so compaction and edits can run before the next turn.
export async function deliverNext(
    next: NextPrompt, state: AgentState | undefined, send: Send, checkpoint: (index: number) => Promise<void>,
    edit?: QueueEdit | null, prepare?: Prepare,
): Promise<NextPrompt | null | undefined> {
    // An open editor owns the first queued prompt. Do not start a stale
    // snapshot while the user is replacing that prompt.
    if (edit || !next.items.length || next.error || !canStartPrompt(state)) return;
    try {
        if (prepare && !await prepare()) return;
        await applyChoice(next, send);
        const item = next.items[0];
        if (item.imagesDropped) throw new Error('Прикрепите изображение заново через редактор.');
        await checkpoint(0);
        await send({ type: 'prompt', message: item.message, images: item.images });
        return next.items.length > 1 ? { items: next.items.slice(1) } : null;
    } catch (error) {
        return { ...next, error: error instanceof Error ? error.message : String(error) };
    }
}
