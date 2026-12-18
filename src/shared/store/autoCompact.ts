import type { AgentState } from '@/shared/services/omp';
import { canStartPrompt } from './nextPrompt';

export const thresholds = [50, 60, 70, 80, 90, 100] as const;
export type CompactThreshold = typeof thresholds[number];

export function compactThreshold(value: string | null): CompactThreshold {
    return thresholds.find(n => String(n) === value) ?? 80;
}

// Only a live, idle agent can be compacted. Never use the rounded ring value
// or the last saved turn's token estimate: both can be stale after a compact.
export function shouldCompact(state: AgentState | undefined, threshold: CompactThreshold, allowQueued = false) {
    if (!state?.contextUsage) return false;
    if (allowQueued
        ? state.isStreaming || state.isPromptRunning || state.isCompacting || state.isBashRunning
        : !canStartPrompt(state)) return false;
    const { tokens, contextWindow, percent } = state.contextUsage;
    if (tokens != null && contextWindow) return tokens * 100 >= contextWindow * threshold;
    return percent != null && percent >= threshold;
}
