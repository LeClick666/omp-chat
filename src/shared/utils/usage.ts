import type { UsageWindow } from '@/shared/services/omp';

export const resetTime = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});

export function resetAt(usage: UsageWindow, generatedAt: number) {
    const minutes = usage.resetMinutes ?? (usage.resetHours != null ? usage.resetHours * 60 : null);
    return minutes === null ? null : generatedAt + minutes * 60_000;
}

export function accountLabel(label?: string) {
    return label?.replace(/^(.{1,2})[^@]*@/, '$1…@');
}

export function percent(value: number) {
    return Math.max(0, Math.min(100, Math.round(value)));
}

// Exhaustion lights the whole indicator without changing the displayed balance.
export function quotaFill(left: number) {
    return left === 0 ? 100 : left;
}

export function usageColor(used: number | null) {
    if (used === null) return 'var(--text-color)';
    if (used >= 70) return 'var(--red-color)';
    return used >= 50 ? 'var(--yellow-color)' : 'var(--green-color)';
}
