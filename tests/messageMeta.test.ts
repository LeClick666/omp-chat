import { expect, test } from 'bun:test';
import type { OmpMessage, Snapshot } from '../src/shared/services/omp';
import { appendHistory, toChatMessage, userMessageFromEvent, type TurnStats } from '../src/shared/store/streaming.store';

const timestamp = 1_797_573_373_938;

test('preserves assistant usage and response timing for the message footer', () => {
    const source: OmpMessage = {
        role: 'assistant', content: 'Готово', usage: { output: 311 },
        timestamp, completedAt: timestamp + 17_207,
    };
    expect(toChatMessage('reply-1', source)?.stats).toEqual({
        tokens: 311, duration: 17_207, timestamp: timestamp + 17_207,
    });
});

test('aggregates work and answer usage from one prompt', () => {
    const prompt: OmpMessage = { role: 'user', content: 'Сделай', timestamp: 1_000 };
    const toolCall: OmpMessage = {
        role: 'assistant', content: [{ type: 'toolCall', toolName: 'read', toolCallId: 'call-1', input: {} }],
        usage: { output: 7 }, timestamp: 1_100, completedAt: 2_000,
    };
    const toolResult: OmpMessage = { role: 'toolResult', toolCallId: 'call-1', toolName: 'read' };
    const answer: OmpMessage = {
        role: 'assistant', content: 'Готово', usage: { output: 11 },
        timestamp: 2_100, completedAt: 5_500,
    };
    const snapshot: Snapshot = {
        mode: 'replace', hasMore: false, cursor: { firstEntryId: null, lastEntryId: null },
        context: {
            entryIds: ['prompt', 'call', 'result', 'answer'],
            messages: [prompt, toolCall, toolResult, answer],
        },
        live: null,
    };
    const turn: TurnStats = { tokens: 0 };
    const reply = appendHistory([], snapshot, turn).find(item => item.role === 'assistant');
    expect(reply?.stats).toEqual({ tokens: 18, duration: 4_500, timestamp: 5_500 });
});

test('does not attach assistant stats to user messages', () => {
    expect(toChatMessage('prompt-1', { role: 'user', content: 'Проверь' })?.stats).toBeUndefined();
});

test('creates an optimistic bubble from a user stream event', () => {
    expect(userMessageFromEvent({
        messageId: 'queued-1',
        message: { role: 'user', content: 'Пожалуйста, посмотри на этот баг' },
    }, 'fallback')).toEqual({
        id: 'queued-1', role: 'user', message: 'Пожалуйста, посмотри на этот баг', attachments: [],
    });
    expect(userMessageFromEvent({
        messageId: 'reply-1',
        message: { role: 'assistant', content: 'Готово' },
    }, 'fallback')).toBeNull();
});
