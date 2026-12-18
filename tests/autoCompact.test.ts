import { expect, test } from 'bun:test';
import type { AgentState } from '../src/shared/services/omp';
import { compactThreshold, shouldCompact } from '../src/shared/store/autoCompact';

const idle: AgentState = {
    isPromptRunning: false, isStreaming: false, isBashRunning: false, isCompacting: false,
    contextUsage: { tokens: 80_000, contextWindow: 100_000 },
};

test('new or invalid preferences compact at 80%, not a value rounded up to 80%', () => {
    for (const saved of [null, '', '0', '120', 'abc']) {
        expect(shouldCompact(idle, compactThreshold(saved))).toBe(true);
        expect(shouldCompact({ ...idle, contextUsage: { tokens: 79_999, contextWindow: 100_000, percent: 80 } }, compactThreshold(saved))).toBe(false);
    }
});

for (const value of [50, 60, 70, 80, 90, 100]) {
    test(`a saved ${value}% threshold applies at the boundary, not one token earlier`, () => {
        const threshold = compactThreshold(String(value));
        const check = (tokens: number) => shouldCompact({ ...idle, contextUsage: { tokens, contextWindow: 200_000 } }, threshold);
        expect(check(value * 2000 - 1)).toBe(false);
        expect(check(value * 2000)).toBe(true);
        expect(check(value * 2000 + 1)).toBe(true);
    });
}

test('skip missing usage and accept an exact percentage when token counts are unavailable', () => {
    expect(shouldCompact(undefined, 50)).toBe(false);
    expect(shouldCompact({ ...idle, contextUsage: { tokens: 100_000 } }, 50)).toBe(false);
    expect(shouldCompact({ ...idle, contextUsage: { tokens: null, percent: null } }, 50)).toBe(false);
    expect(shouldCompact({ ...idle, contextUsage: { tokens: null, percent: 79.9 } }, 80)).toBe(false);
    expect(shouldCompact({ ...idle, contextUsage: { tokens: null, percent: 80 } }, 80)).toBe(true);
});

test('never interrupt an active turn, native compaction or a queued prompt', () => {
    for (const busy of [
        { isStreaming: true }, { isPromptRunning: true }, { isBashRunning: true }, { isCompacting: true },
        { queuedMessageCount: 1 }, { queuedMessages: { followUp: ['next'] } },
        { queuedMessages: { followUp: [], steering: ['clarify'] } },
    ]) expect(shouldCompact({ ...idle, ...busy }, 50)).toBe(false);
});
test('can compact before a locally held prompt while still refusing a native queued turn', () => {
    const queued = { ...idle, queuedMessages: { followUp: ['next'], steering: [] } };
    expect(shouldCompact(queued, 50)).toBe(false);
    expect(shouldCompact(queued, 50, true)).toBe(true);
});
