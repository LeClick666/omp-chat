import { useLayoutEffect, useState } from 'preact/hooks';
import { useChatStore } from '@/shared/store/chat.store';

const draftKey = (id: string | null) => `omp:draft:${id ?? 'new'}`;

function readDraft(id: string | null) {
    try {
        return localStorage.getItem(draftKey(id)) ?? '';
    } catch {
        return '';
    }
}

function saveDraft(id: string | null, text: string) {
    try {
        if (text) localStorage.setItem(draftKey(id), text);
        else localStorage.removeItem(draftKey(id));
    } catch (error) {
        console.warn('Не удалось сохранить черновик на этом устройстве', error);
    }
}

export function discardDraft(id: string) {
    saveDraft(id, '');
}

export function usePromptDraft() {
    const id = useChatStore(s => s.chatId);
    const [value, setValue] = useState(() => readDraft(id));
    useLayoutEffect(() => {
        const restore = () => setValue(readDraft(id));
        const onStorage = (event: StorageEvent) => {
            if (event.key === draftKey(id) || event.key === null) restore();
        };
        window.addEventListener('storage', onStorage);
        window.addEventListener('pageshow', restore);
        return () => {
            window.removeEventListener('storage', onStorage);
            window.removeEventListener('pageshow', restore);
        };
    }, [id]);

    return {
        value,
        update(text: string) {
            setValue(text);
            // No debounce: navigation or closing the tab can immediately follow input.
            saveDraft(id, text);
        },
        sent() {
            // The request may finish after another tab has edited this draft.
            if (readDraft(id) === value) saveDraft(id, '');
            setValue(current => current === value ? '' : current);
        },
    };
}
