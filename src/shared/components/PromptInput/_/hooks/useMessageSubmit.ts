import { useState } from 'preact/hooks';
import { useChatPanelStore, useChatPanelStoreApi } from '@/shared/store/chatContext';
import type { ImageBlock } from '@/shared/services/omp';

function readImage(file: File): Promise<ImageBlock> {
    const { promise, resolve, reject } = Promise.withResolvers<ImageBlock>();
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
        const url = reader.result as string;
        resolve({ type: 'image', data: url.slice(url.indexOf(',') + 1), mimeType: file.type });
    };
    reader.readAsDataURL(file);
    return promise;
}

export function useMessageSubmit() {
    const [submitting, setSubmitting] = useState(false);
    const store = useChatPanelStoreApi();
    const pending = useChatPanelStore(s => s.pending && !s.manualCompact);
    const submit = async (value: string, files: File[]) => {
        if (submitting || pending) return false;
        const { send, revision, queueEdit } = store.getState();
        setSubmitting(true);
        try {
            if (!files.length) return await send(value.trim(), []);
            const images = await Promise.all(files.map(readImage));
            const current = store.getState();
            if (current.revision !== revision || current.queueEdit?.token !== queueEdit?.token) return false;
            return await send(value.trim(), images);
        } catch {
            if (store.getState().revision === revision) store.setState({ error: 'Не удалось прочитать изображение.' });
            return false;
        } finally {
            setSubmitting(false);
        }
    };
    return { submit, pending: submitting || pending };
}
