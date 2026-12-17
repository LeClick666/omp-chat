import type { Snapshot } from '@/shared/services/omp';

export type Generation = { tokens: number; duration: number };

// Use the same cursor as the transcript. A replacement can switch branches,
// while an append contains only the newly committed messages.
export function generationHistory(previous: Generation | null, { mode, context }: Snapshot): Generation | null {
    const saved = mode === 'append' ? previous : null;
    let tokens = 0;
    let duration = 0;
    for (const message of context.messages) {
        if (message.role !== 'assistant') continue;
        const output = message.usage?.output;
        const ms = message.duration ?? (message.completedAt && message.timestamp
            ? message.completedAt - message.timestamp : 0);
        if (!output || output < 0 || ms <= 0) continue;
        tokens += output;
        duration += ms;
    }
    if (!duration) return saved;
    return { tokens: tokens + (saved?.tokens ?? 0), duration: duration + (saved?.duration ?? 0) };
}

export function averageRate(saved: Generation | null, live: Generation | null) {
    const duration = (saved?.duration ?? 0) + (live?.duration ?? 0);
    const tokens = (saved?.tokens ?? 0) + (live?.tokens ?? 0);
    return duration > 0 ? tokens * 1000 / duration : null;
}
