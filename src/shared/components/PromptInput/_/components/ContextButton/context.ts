import type { ContextUsage } from '@/shared/services/omp';
import { percent } from '@/shared/utils/usage';

export function contextStats(usage: ContextUsage | null, modelWindow: number | undefined, newChat: boolean) {
    const capacity = usage?.contextWindow || modelWindow;
    const used = newChat ? 0 : usage?.tokens;
    const ratio = newChat ? 0 : usage?.percent ?? (used != null && capacity ? used * 100 / capacity : null);
    return {
        used, capacity,
        free: used != null && capacity ? Math.max(0, capacity - used) : null,
        estimated: !!usage && !usage.contextWindow,
        fill: ratio === null ? null : percent(ratio),
    };
}
