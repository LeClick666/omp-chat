import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import styles from './Skeleton.module.scss';

type Shape = { width?: number | string; height?: number; radius?: number };

export function Skeleton({ width = '100%', height = 11, radius }: Shape) {
    return <span aria-hidden="true" className={styles.shape} style={{ width, height, borderRadius: radius }} />;
}

// Keep the real image mounted: lazy loading, intrinsic sizing and alt text still belong to the browser.
export function LoadingImage({ className = '', ...props }: JSX.ImgHTMLAttributes<HTMLImageElement>) {
    const [settled, setSettled] = useState<typeof props.src>();
    const busy = !!props.src && props.src !== settled;
    const finish = () => setSettled(props.src);
    return <img {...props} className={busy ? `${className} ${styles.image}` : className}
        aria-busy={busy} onLoad={finish} onError={finish} />;
}
