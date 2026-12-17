import { expect, test } from 'bun:test';
import type { ImageBlock } from '../src/shared/services/omp';
import { beginEdit, finishEdit, insertionIndex, queueChanged, type QueuedPrompt, type QueueEdit } from '../src/shared/store/queueEdit';

// Model OMP's first-match removal and append-only queue, including independent
// image payloads for identical captions. Deliveries can happen between calls.
function session(...messages: (string | QueuedPrompt)[]) {
    const queue = messages.map(item => typeof item === 'string' ? { message: item } : item);
    let edit: QueueEdit | null = null;
    return {
        queue,
        texts: () => queue.map(item => item.message),
        get edit() { return edit; },
        async take(text: string) {
            const index = queue.findIndex(item => item.message === text);
            if (index < 0) return { removed: false };
            const [item] = queue.splice(index, 1);
            return { removed: true, images: item.images, imagesDropped: item.imagesDropped };
        },
        async enqueue(message: string, images?: ImageBlock[]) { queue.push({ message, images }); },
        async save(next: QueueEdit | null) { edit = next; },
    };
}

const image = (data: string): ImageBlock => ({ type: 'image', data, mimeType: 'image/png' });

test('editing the middle prompt lets only its predecessor run and keeps the original slot', async () => {
    const chat = session('первый', 'второй', 'третий');
    await beginEdit(chat.texts(), 1, chat);
    expect(chat.texts()).toEqual(['первый']);
    expect(chat.edit!.items[0].message).toBe('второй');
    await finishEdit(chat.edit!, chat.texts(), chat, { message: 'новый второй' });
    expect(chat.texts()).toEqual(['первый', 'новый второй', 'третий']);
    expect(chat.edit).toBeNull();
});

test('finished predecessors disappear, messages from another client stay behind the edit', async () => {
    const chat = session('A', 'B', 'C', 'D');
    await beginEdit(chat.texts(), 2, chat);
    chat.queue.shift();
    await chat.enqueue('E');
    expect(insertionIndex(chat.edit!.before, chat.texts())).toBe(1);
    await finishEdit(chat.edit!, chat.texts(), chat, { message: 'X' });
    expect(chat.texts()).toEqual(['B', 'X', 'D', 'E']);
});

test('matching captions retain their own images, including an earlier copy and a later copy', async () => {
    const copies = ['a', 'b', 'c'].map(data => ({ message: 'одинаковые', images: [image(data)] }));
    const chat = session(copies[0], 'разделитель', copies[1], copies[2]);
    await beginEdit(chat.texts(), 2, chat);
    expect(chat.queue).toEqual([copies[0], { message: 'разделитель' }]);
    expect(chat.edit!.items[0].images).toEqual(copies[1].images);
    await finishEdit(chat.edit!, chat.texts(), chat, { message: 'замена', images: [image('d')] });
    expect(chat.queue).toEqual([copies[0], { message: 'разделитель' }, { message: 'замена', images: [image('d')] }, copies[2]]);
});

test('cancel restores the original caption and images even after the preceding prompt has started', async () => {
    const photo = { message: 'кадр', images: [image('photo')] };
    const chat = session('A', photo, 'C');
    await beginEdit(chat.texts(), 1, chat);
    chat.queue.shift();
    await finishEdit(chat.edit!, chat.texts(), chat);
    expect(chat.queue).toEqual([photo, { message: 'C' }]);
});

test('a prompt already taken by OMP is not resubmitted and the withdrawn tail is put back', async () => {
    const chat = session('B', 'C', 'D');
    const before = chat.texts();
    chat.queue.shift();
    await expect(beginEdit(before, 0, chat)).rejects.toThrow(queueChanged);
    expect(chat.texts()).toEqual(['C', 'D']);
    expect(chat.edit).toBeNull();
});

test('failed restoration keeps only unacknowledged prompts for recovery', async () => {
    const chat = session('A', 'B', 'C');
    await beginEdit(chat.texts(), 0, chat);
    await expect(finishEdit(chat.edit!, [], {
        ...chat,
        async enqueue(message) {
            if (message === 'B') throw new Error('недоступно');
            await chat.enqueue(message);
        },
    }, { message: 'X' })).rejects.toThrow('недоступно');
    expect(chat.texts()).toEqual(['X']);
    expect(chat.edit!.items.map(item => item.message)).toEqual(['B', 'C']);
    await finishEdit(chat.edit!, chat.texts(), chat);
    expect(chat.texts()).toEqual(['X', 'B', 'C']);
});
