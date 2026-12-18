import type { QueueEdit } from './queueEdit';
import type { NextPrompt } from './nextPrompt';

export type SavedQueue = { edit: QueueEdit | null; next: NextPrompt | null };
const nextKey = (session: string) => `next:${session}`;
const receiptKey = (session: string) => `sending:${session}`;

// A held tail may include multiple 5 MB images. Keep it out of the synchronous
// text draft store and survive a reload or switching to a different chat.
const storeName = 'edits';
export const editDraftKey = (session: string) => `omp:queue-draft:${session}`;
let database: Promise<IDBDatabase> | undefined;

function open() {
    return database ??= new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('omp:queue', 1);
        request.onupgradeneeded = () => request.result.createObjectStore(storeName);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
    });
}

export async function savedQueue(session: string): Promise<SavedQueue> {
    const db = await open();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName);
        const store = tx.objectStore(storeName);
        const edit = store.get(session);
        const next = store.get(nextKey(session));
        const receipt = store.get(receiptKey(session));
        tx.oncomplete = () => {
            let pending: NextPrompt | null = next.result ?? null;
            // Another tab can take the lock after a reload between POST and ACK.
            // Never resend an ambiguous message without a user decision.
            if (pending && receipt.result !== undefined) {
                if (receipt.result) pending = { items: pending.items.slice(receipt.result) };
                pending.error = 'Подтверждение отправки не получено. Проверьте историю перед повтором.';
            }
            resolve({ edit: edit.result ?? null, next: pending });
        };
        tx.onabort = () => reject(tx.error);
    });
}

export async function deferredSessions(): Promise<string[]> {
    const db = await open();
    return new Promise((resolve, reject) => {
        const keys = db.transaction(storeName).objectStore(storeName).getAllKeys(IDBKeyRange.bound('next:', 'next;'));
        keys.onsuccess = () => resolve(keys.result.map(key => String(key).slice('next:'.length)));
        keys.onerror = () => reject(keys.error);
    });
}

export async function saveQueue(session: string, change: Partial<SavedQueue> & { sending?: number }): Promise<void> {
    const db = await open();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        if (change.edit !== undefined) {
            if (change.edit) store.put(change.edit, session);
            else store.delete(session);
        }
        // Checkpoint just the cursor, never reserialize the remaining images per POST.
        if (change.sending !== undefined) store.put(change.sending, receiptKey(session));
        if (change.next !== undefined) {
            store.delete(receiptKey(session));
            if (change.next) store.put(change.next, nextKey(session));
            else store.delete(nextKey(session));
        }
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
    });
}

const queueLock = (session: string) => `omp:queue:${session}`;
const localLocks = new Map<string, Promise<void>>();
const editReservations = new Set<string>();

// Reserve the queue before waiting for the async edit transaction. The
// deferred worker can then see the user's intent even if agent_end arrives
// in the same event-loop turn.
export function reserveQueueEdit(session: string) {
    editReservations.add(session);
    let released = false;
    return () => {
        if (released) return;
        released = true;
        editReservations.delete(session);
    };
}

export function queueEditReserved(session: string) {
    return editReservations.has(session);
}

export async function lockQueue<T>(session: string, work: () => Promise<T>): Promise<T> {
    if (navigator.locks) return await navigator.locks.request(queueLock(session), work);
    const previous = localLocks.get(session) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>(resolve => { release = resolve; });
    localLocks.set(session, current);
    await previous;
    try {
        return await work();
    } finally {
        release();
        if (localLocks.get(session) === current) localLocks.delete(session);
    }
}

// All tabs receive agent_end. Do not queue another compact behind the tab
// already performing it, or run one in the middle of a queue edit.
export async function tryLockQueue(session: string, work: () => Promise<void>) {
    if (!navigator.locks) return work();
    await navigator.locks.request(queueLock(session), { ifAvailable: true }, lock => lock ? work() : undefined);
}
