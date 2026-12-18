import { expect, test } from 'bun:test';
import type { AgentState, Model, Models } from '../src/shared/services/omp';
import { deliverNext, selectNext, type NextPrompt } from '../src/shared/store/nextPrompt';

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

test('an active queue edit blocks delivery of a stale first prompt', async () => {
    const commands: string[] = [];
    const editing = { token: 'edit-1', before: [], items: [{ message: 'old first' }] };
    const result = await deliverNext(staged, idle, async command => { commands.push(command.type); },
        async () => { commands.push('checkpoint'); }, editing);
    expect(result).toBeUndefined();
    expect(commands).toEqual([]);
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

test('queued photo uses the new model and effort, then hands back the tail in the original order', async () => {
    const photo = { type: 'image' as const, data: 'YWJj', mimeType: 'image/png' };
    const requests: unknown[] = [];
    const result = await deliverNext({ ...staged, items: [{ message: '', images: [photo] }, ...staged.items] }, idle,
        async command => { requests.push(command); }, async index => { requests.push(index); });
    expect(result).toBeNull();
    expect(requests).toEqual([
        { type: 'set_model', ...target }, { type: 'set_thinking_level', level: 'high' },
        { type: 'set_follow_up_mode', mode: 'one-at-a-time' },
        0, { type: 'prompt', message: '', images: [photo] },
        1, { type: 'follow_up', message: 'A', images: undefined },
        2, { type: 'follow_up', message: 'B', images: undefined },
    ]);
});

test('an unavailable selection never sends a prompt under old settings; a partial delivery keeps only the missing tail', async () => {
    const delivered: string[] = [];
    const mark = async (index: number) => { delivered.push(`submit:${index}`); };
    const refused = await deliverNext(staged, idle, async command => {
        if (command.type === 'set_thinking_level') throw new Error('incompatible');
        delivered.push(command.type);
    }, mark);
    expect(refused).toEqual({ ...staged, error: 'incompatible' });
    expect(delivered).toEqual(['set_model']);
    const remaining = await deliverNext(staged, idle, async command => {
        if (command.type === 'follow_up') throw new Error('offline');
        if (command.type === 'prompt') delivered.push(String(command.message));
    }, mark);
    expect(remaining).toEqual({ items: [{ message: 'B' }], error: 'offline' });
    expect(delivered).toEqual(['set_model', 'submit:0', 'A', 'submit:1']);
});
