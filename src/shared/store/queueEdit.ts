import type { ImageBlock } from '@/shared/services/omp';

export type QueuedPrompt = { message: string; images?: ImageBlock[]; imagesDropped?: boolean };
export type QueueEdit = {
    token: string;
    before: string[];
    // The first item is being edited. Later ones wait here so they cannot overtake it.
    items: QueuedPrompt[];
};

export type QueueChange = { queue: string[]; index: number } | { token: string; replacement?: QueuedPrompt };

type QueueActions = {
    take(message: string): Promise<{ removed: boolean; images?: ImageBlock[]; imagesDropped?: boolean }>;
    enqueue(message: string, images?: ImageBlock[]): Promise<void>;
    save(edit: QueueEdit | null): Promise<void>;
};

export const queueChanged = 'Очередь уже изменилась. Выберите сообщение ещё раз.';

// Earlier prompts can finish while the editor is open. Anything newly appended
// from another OMP client belongs *after* the held messages.
export function insertionIndex(before: string[], queue: string[]) {
    let next = 0;
    for (const message of before) {
        if (next === queue.length) break;
        if (message === queue[next]) next++;
    }
    return next;
}

// OMP can only remove the first exact text match and append at the end. Take
// from the back so the next prompt never passes the one being withdrawn.
async function withdraw(queue: string[], index: number, actions: QueueActions, editing?: QueueEdit) {
    const held: QueuedPrompt[] = [];
    let start = index;
    try {
        for (let i = queue.length - 1; i >= start; i--) {
            const message = queue[i];
            // If two captions match, the first removal returns the first one's
            // images. Include the intervening range and keep each occurrence.
            let slot = queue.indexOf(message);
            while (held[slot]) slot = queue.indexOf(message, slot + 1);
            start = Math.min(start, slot);
            const { removed, images, imagesDropped } = await actions.take(message);
            if (!removed) throw new Error(queueChanged);
            held[slot] = { message: images?.length && message === '[Image]' ? '' : message, images, imagesDropped };
        }
        while (start < index) {
            const item = held[start];
            await actions.enqueue(item.message, item.images);
            start++;
        }
        return held.slice(index);
    } catch (error) {
        // A delivery can beat the removal. Only return messages we actually took.
        const taken = held.slice(start).filter(Boolean);
        if (taken.length) {
            if (editing) await actions.save({ ...editing, items: editing.items.concat(taken) });
            else await restoreQueue({ token: crypto.randomUUID(), before: queue.slice(0, start), items: taken }, actions);
        }
        throw error;
    }
}

export async function beginEdit(queue: string[], index: number, actions: QueueActions) {
    const items = await withdraw(queue, index, actions);
    const edit = { token: crypto.randomUUID(), before: queue.slice(0, index), items };
    try {
        await actions.save(edit);
    } catch (error) {
        // Storage was unavailable. Never leave a successfully withdrawn tail stranded.
        await restoreQueue(edit, actions);
        throw error;
    }
}

async function restoreQueue(edit: QueueEdit, actions: QueueActions, replacement?: QueuedPrompt) {
    let sent = 0;
    try {
        for (const original of edit.items) {
            const item = sent === 0 && replacement ? replacement : original;
            if (item.imagesDropped) throw new Error('OMP не вернул большое вложение. Прикрепите изображение заново.');
            await actions.enqueue(item.message, item.images);
            sent++;
        }
    } catch (error) {
        // Retrying after a partial failure must not submit an acknowledged item twice.
        if (sent) {
            const before = edit.before.slice();
            before.push((replacement ?? edit.items[0]).message);
            for (let i = 1; i < sent; i++) before.push(edit.items[i].message);
            edit = { token: crypto.randomUUID(), before, items: edit.items.slice(sent) };
        }
        await actions.save(edit);
        throw error;
    }
    await actions.save(null);
}

export async function finishEdit(edit: QueueEdit, queue: string[], actions: QueueActions, replacement?: QueuedPrompt) {
    const index = insertionIndex(edit.before, queue);
    if (index < queue.length) {
        const later = await withdraw(queue, index, actions, edit);
        edit = { ...edit, before: queue.slice(0, index), items: edit.items.concat(later) };
    }
    await restoreQueue(edit, actions, replacement);
}
