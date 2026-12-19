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
    const [reading, setReading] = useState(false);
    const store = useChatPanelStoreApi();
    const pending = useChatPanelStore(s => s.pending);
    const submit = async (value: string, files: File[]) => {
        if (reading || pending) return false;
        const { send, revision, queueEdit } = store.getState();
        if (!files.length) return send(value.trim(), []);
        setReading(true);
        try {
            const images = await Promise.all(files.map(readImage));
            const current = store.getState();
            if (current.revision !== revision || current.queueEdit?.token !== queueEdit?.token) return false;
            return await send(value.trim(), images);
        } catch {
            if (store.getState().revision === revision) store.setState({ error: 'Не удалось прочитать изображение.' });
            return false;
        } finally {
            setReading(false);
        }
    };
    return { submit, pending: reading || pending };
}
