import { useLayoutEffect, useRef } from 'preact/hooks';
import { useUIStore } from '@/shared/store/ui.store';
import { LoadingImage } from '@/shared/components/Skeleton';
import { IconClose } from '@/shared/icons/IconClose';
import styles from './ImagePreview.module.scss';

export function ImagePreview() {
    const imagePreview = useUIStore(s => s.imagePreview);
    const setImagePreview = useUIStore(s => s.setImagePreview);
    const dialog = useRef<HTMLDialogElement>(null);

    useLayoutEffect(() => {
        const el = dialog.current;
        if (!el) return;
        el.showModal();
        return () => el.close();
    }, [imagePreview]);

    if (!imagePreview) return null;
    const close = () => setImagePreview(null);
    return (
        <dialog ref={dialog} className={styles.overlay} data-swipe-ignore="true" aria-label="Просмотр изображения"
            onCancel={close} onClick={event => { if (event.target === event.currentTarget) close(); }}>
            <LoadingImage src={imagePreview} alt="Изображение в полном размере" className={styles.image} />
            <button type="button" className={styles.closeButton} onClick={close} aria-label="Закрыть" title="Закрыть (Esc)">
                <IconClose fill="currentColor" />
            </button>
        </dialog>
    );
}
