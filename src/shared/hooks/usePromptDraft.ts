import { useLayoutEffect, useState } from 'preact/hooks';
import { useChatPanelStore } from '@/shared/store/chatContext';
import type { QueueEdit } from '@/shared/store/queueEdit';
import { editDraftKey } from '@/shared/store/queueStorage';
import { discardQueue } from '@/shared/store/deferredQueue';

const draftKey = (id: string | null) => `omp:draft:${id ?? 'new'}`;

function readDraft(key: string, initial = '') {
    try {
        return localStorage.getItem(key) ?? initial;
    } catch {
        return initial;
    }
}

function saveDraft(key: string, text: string | null) {
    try {
        if (text !== null) localStorage.setItem(key, text);
        else localStorage.removeItem(key);
    } catch (error) {
        console.warn('Не удалось сохранить черновик на этом устройстве', error);
    }
}

export function discardDraft(id: string) {
    saveDraft(draftKey(id), null);
    saveDraft(editDraftKey(id), null);
    void discardQueue(id).catch(error => console.warn('Не удалось очистить сохранённую очередь', error));
}

export function usePromptDraft(edit: QueueEdit | null) {
    const id = useChatPanelStore(s => s.chatId);
    const key = edit && id ? editDraftKey(id) : draftKey(id);
    const initial = edit?.items[0].message ?? '';
    const [value, setValue] = useState(() => readDraft(key, initial));
    useLayoutEffect(() => {
        const restore = () => setValue(readDraft(key, initial));
        restore();
        const onStorage = (event: StorageEvent) => {
            if (event.key === key || event.key === null) restore();
        };
        window.addEventListener('storage', onStorage);
        window.addEventListener('pageshow', restore);
        return () => {
            window.removeEventListener('storage', onStorage);
            window.removeEventListener('pageshow', restore);
        };
    }, [key, initial, edit?.token]);

    return {
        value,
        update(text: string) {
            setValue(text);
            // An empty edit must not bring the original prompt back on reload.
            saveDraft(key, edit ? text : text || null);
        },
        sent() {
            // The request may finish after another tab has edited this draft.
            if (readDraft(key) === value) saveDraft(key, null);
            setValue(current => current === value ? '' : current);
        },
    };
}
