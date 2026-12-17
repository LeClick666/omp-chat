import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { QueueEdit } from '@/shared/store/queueEdit';
import { useChatStore } from '@/shared/store/chat.store';

export const imageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

export function useAttachedFiles(edit: QueueEdit | null) {
    const normal = useState<File[]>([]);
    const editing = useState<File[]>([]);
    const [files, setFiles] = edit ? editing : normal;
    const setEditing = editing[1];
    useLayoutEffect(() => {
        if (!edit) return;
        const images = edit.items[0].images;
        setEditing(images?.map(({ data, mimeType }, index) => {
            const binary = atob(data);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
            return new File([bytes], `Изображение ${index + 1}.${mimeType.split('/')[1]}`, { type: mimeType });
        }) ?? []);
        return () => setEditing([]);
    }, [edit?.token]);
    const [dragging, setDragging] = useState(false);
    const fileInput = useRef<HTMLInputElement>(null);

    const addFiles = useCallback((list: FileList) => {
        if (useChatStore.getState().pending) return;
        const valid = Array.from(list).filter(file => imageTypes.includes(file.type) && file.size <= 5 * 1024 * 1024);
        if (valid.length !== list.length) {
            useChatStore.setState({ error: 'Можно прикрепить изображения JPEG, PNG, GIF и WebP размером до 5 МБ каждое.' });
        }
        if (valid.length) setFiles(previous => previous.concat(valid));
    }, [setFiles]);

    useEffect(() => {
        const drag = (event: DragEvent) => {
            if (!event.dataTransfer?.types.includes('Files')) return;
            event.preventDefault();
            if (!useChatStore.getState().pending) setDragging(true);
        };
        const leave = (event: DragEvent) => {
            if (!event.relatedTarget) setDragging(false);
        };
        const drop = (event: DragEvent) => {
            setDragging(false);
            const files = event.dataTransfer?.files;
            if (!files?.length) return;
            event.preventDefault();
            addFiles(files);
        };
        const paste = (event: ClipboardEvent) => {
            if (!event.clipboardData?.files.length) return;
            event.preventDefault();
            addFiles(event.clipboardData.files);
        };
        window.addEventListener('dragenter', drag);
        window.addEventListener('dragover', drag);
        window.addEventListener('dragleave', leave);
        window.addEventListener('drop', drop);
        window.addEventListener('paste', paste);
        return () => {
            window.removeEventListener('dragenter', drag);
            window.removeEventListener('dragover', drag);
            window.removeEventListener('dragleave', leave);
            window.removeEventListener('drop', drop);
            window.removeEventListener('paste', paste);
        };
    }, [addFiles]);

    return { files, setFiles, fileInput, addFiles, dragging };
}
