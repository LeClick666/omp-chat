import { useState } from 'preact/hooks';
import { useChatStore } from '@/shared/store/chat.store';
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
    const pending = useChatStore(s => s.pending);
    const submit = async (value: string, files: File[]) => {
        if (reading || pending) return false;
        const { send, revision, queueEdit } = useChatStore.getState();
        if (!files.length) return send(value.trim(), []);
        setReading(true);
        try {
            const images = await Promise.all(files.map(readImage));
            const current = useChatStore.getState();
            if (current.revision !== revision || current.queueEdit?.token !== queueEdit?.token) return false;
            return await send(value.trim(), images);
        } catch {
            if (useChatStore.getState().revision === revision) useChatStore.setState({ error: 'Не удалось прочитать изображение.' });
            return false;
        } finally {
            setReading(false);
        }
    };
    return { submit, pending: reading || pending };
}
