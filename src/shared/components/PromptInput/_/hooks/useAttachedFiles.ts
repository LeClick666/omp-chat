import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { useChatStore } from '@/shared/store/chat.store';

export const imageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

export function useAttachedFiles() {
    const [files, setFiles] = useState<File[]>([]);
    const [dragging, setDragging] = useState(false);
    const fileInput = useRef<HTMLInputElement>(null);

    const addFiles = useCallback((list: FileList) => {
        if (useChatStore.getState().pending) return;
        const valid = Array.from(list).filter(file => imageTypes.includes(file.type) && file.size <= 5 * 1024 * 1024);
        if (valid.length !== list.length) {
            useChatStore.setState({ error: 'Можно прикрепить изображения JPEG, PNG, GIF и WebP размером до 5 МБ каждое.' });
        }
        if (valid.length) setFiles(previous => previous.concat(valid));
    }, []);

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
