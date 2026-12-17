import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { IconClose } from '@/shared/icons/IconClose';
import { LoadingImage } from '@/shared/components/Skeleton';
import { useUIStore } from '@/shared/store/ui.store';
import styles from './AttachedFiles.module.scss';

// Clipboard images often all have the same name. Keep the remaining thumbnails
// and their blob URLs mounted when a file is removed from the middle.
const fileKeys = new WeakMap<File, number>();
let nextFileKey = 0;
function fileKey(file: File) {
    if (!fileKeys.has(file)) fileKeys.set(file, ++nextFileKey);
    return fileKeys.get(file);
}

function Preview({ file, remove, disabled }: { file: File; remove: () => void; disabled: boolean }) {
    const setImagePreview = useUIStore(s => s.setImagePreview);
    const url = useMemo(() => URL.createObjectURL(file), [file]);
    useEffect(() => () => {
        if (useUIStore.getState().imagePreview === url) setImagePreview(null);
        URL.revokeObjectURL(url);
    }, [url, setImagePreview]);
    const label = `Открыть изображение: ${file.name}`;
    const removeLabel = `Удалить изображение: ${file.name}`;
    return (
        <div className={styles.card}>
            <button type="button" className={styles.preview} onClick={() => setImagePreview(url)}
                aria-label={label} title={label} aria-haspopup="dialog">
                <LoadingImage src={url} alt="" decoding="async" loading="lazy" draggable={false} />
                <span>{file.name}</span>
            </button>
            <button type="button" className={styles.remove} onClick={remove} disabled={disabled}
                aria-label={removeLabel} title={removeLabel}>
                <IconClose size={18} fill="currentColor" />
            </button>
        </div>
    );
}

export function AttachedFiles({ files, remove, disabled }: { files: File[]; remove: (index: number) => void; disabled: boolean }) {
    const container = useRef<HTMLDivElement>(null);
    const count = useRef(0);
    useLayoutEffect(() => {
        const list = container.current;
        if (list && files.length > count.current) list.scrollTop = list.scrollHeight;
        count.current = files.length;
    }, [files.length]);
    if (!files.length) return null;
    return (
        <div ref={container} className={styles.filesContainer} role="group" aria-label={`Прикреплённые изображения: ${files.length}`}>
            {files.map((file, i) => <Preview key={fileKey(file)} file={file} remove={() => remove(i)} disabled={disabled} />)}
        </div>
    );
}
