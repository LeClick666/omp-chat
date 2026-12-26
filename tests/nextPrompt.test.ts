import { expect, test } from 'bun:test';
import type { AgentState, Model, Models } from '../src/shared/services/omp';
import { deliverNext, selectNext, type NextPrompt } from '../src/shared/store/nextPrompt';
import { lockDelivery, lockQueue } from '../src/shared/store/queueStorage';

const active = { provider: 'one', modelId: 'fast' };
const target = { provider: 'two', modelId: 'fast' };
const plain = { provider: 'one', modelId: 'plain' };
const option = (model: Model, thinkingLevels: string[]) => ({
    provider: model.provider, id: model.modelId, name: model.modelId, thinkingLevels,
});
const models: Models = { modelList: [option(active, ['low', 'high']), option(target, ['low', 'high']), option(plain, [])] };
const chat = { model: active, thinkingLevel: 'low', models, next: null };
const idle: AgentState = { isStreaming: false, isPromptRunning: false, isBashRunning: false, isCompacting: false };
const staged: NextPrompt = { model: target, thinkingLevel: 'high', items: [{ message: 'A' }, { message: 'B' }] };

test('effort and provider can be picked in either order; returning to the active model cancels only the model change', () => {
    const effort = { thinkingLevel: 'high' };
    const first = selectNext(chat, effort);
    const second = selectNext(chat, { model: target });
    const expected = { model: target, thinkingLevel: 'high' };
    expect(selectNext({ ...chat, next: { ...first, items: [] } }, { model: target })).toEqual(expected);
    expect(selectNext({ ...chat, next: { ...second, items: [] } }, effort)).toEqual(expected);
    expect(selectNext({ ...chat, next: staged }, { model: active })).toEqual({ model: undefined, ...effort });
    expect(selectNext({ ...chat, next: staged }, { model: plain })).toEqual({ model: plain, thinkingLevel: '' });
});

test('an active edit blocks a stale first prompt and the saved replacement becomes next', async () => {
    const commands: string[] = [];
    const queued = { ...staged, items: [...staged.items, { message: 'C' }] };
    const editing = { token: 'edit-1', before: [], items: [{ message: 'old first' }, { message: 'B' }, { message: 'C' }] };
    const result = await deliverNext(queued, idle, async command => { commands.push(command.type); },
        async () => { commands.push('checkpoint'); }, editing);
    expect(result).toBeUndefined();
    expect(commands).toEqual([]);

    const sent: string[] = [];
    const tail = await deliverNext({ ...queued, items: [{ message: 'new first' }, { message: 'B' }, { message: 'C' }] },
        idle, async command => { if (command.type === 'prompt') sent.push(String(command.message)); }, async () => {});
    expect(tail).toEqual({ items: [{ message: 'B' }, { message: 'C' }] });
    expect(sent).toEqual(['new first']);
});

test('a fourth prompt can be saved during compaction but delivery stays serialized', async () => {
    const id = 'compact-while-queueing';
    const started = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const sent: string[] = [];
    let queue: NextPrompt | null = { items: [{ message: 'A' }, { message: 'B' }, { message: 'C' }] };
    const compact = lockDelivery(id, async () => {
        started.resolve();
        await finish.promise;
    });
    await started.promise;
    const delivery = lockDelivery(id, () => lockQueue(id, async () => {
        queue = await deliverNext(queue!, idle, async command => {
            if (command.type === 'prompt') sent.push(String(command.message));
        }, async () => {}) ?? null;
    }));
    try {
        await lockQueue(id, async () => { queue!.items.push({ message: 'D' }); });
        expect(sent).toEqual([]);
        expect(queue.items.map(item => item.message)).toEqual(['A', 'B', 'C', 'D']);
    } finally {
        finish.resolve();
        await Promise.all([compact, delivery]);
    }
    expect(sent).toEqual(['A']);
    expect(queue).toEqual({ items: [{ message: 'B' }, { message: 'C' }, { message: 'D' }] });
});

test('no model or effort command during tool gaps, streaming, compaction, shell execution, steer or native queue drain', async () => {
    const commands: string[] = [];
    const send = async ({ type }: { type: string }) => { commands.push(type); };
    const mark = async (index: number) => { commands.push(`submit:${index}`); };
    for (const busy of [{ isStreaming: true }, { isPromptRunning: true }, { isCompacting: true }, { isBashRunning: true },
        { queuedMessageCount: 1 }, { queuedMessages: { followUp: [], steering: ['clarify'] } },
        { queuedMessages: { followUp: ['native'] } }]) {
        await deliverNext(staged, { ...idle, ...busy }, send, mark);
    }
    await deliverNext({ ...staged, items: [] }, idle, send, mark);
    await deliverNext({ ...staged, error: 'unconfirmed' }, idle, send, mark);
    expect(commands).toEqual([]);
});

test('queued photo uses the new model and effort, then holds the tail for the next turn', async () => {
    const photo = { type: 'image' as const, data: 'YWJj', mimeType: 'image/png' };
    const requests: unknown[] = [];
    const result = await deliverNext({ ...staged, items: [{ message: '', images: [photo] }, ...staged.items] }, idle,
        async command => { requests.push(command); }, async index => { requests.push(index); });
    expect(result).toEqual({ items: [{ message: 'A' }, { message: 'B' }] });
    expect(requests).toEqual([
        { type: 'set_model', ...target }, { type: 'set_thinking_level', level: 'high' },
        0, { type: 'prompt', message: '', images: [photo] },
    ]);
});

test('an unavailable selection never sends a prompt under old settings; a failed first prompt keeps the whole queue', async () => {
    const delivered: string[] = [];
    const mark = async (index: number) => { delivered.push(`submit:${index}`); };
    const refused = await deliverNext(staged, idle, async command => {
        if (command.type === 'set_thinking_level') throw new Error('incompatible');
        delivered.push(command.type);
    }, mark);
    expect(refused).toEqual({ ...staged, error: 'incompatible' });
    expect(delivered).toEqual(['set_model']);
    const failed = await deliverNext(staged, idle, async command => {
        if (command.type === 'prompt') throw new Error('offline');
        delivered.push(command.type);
    }, mark);
    expect(failed).toEqual({ ...staged, error: 'offline' });
    expect(delivered).toEqual(['set_model', 'set_model', 'set_thinking_level', 'submit:0']);
});
