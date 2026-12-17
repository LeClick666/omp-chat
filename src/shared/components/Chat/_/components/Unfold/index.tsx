import type { ComponentChild } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import styles from './Unfold.module.scss';

// Keep the contents just through the closing transition. Closed tool results
// can contain thousands of lines of highlighted code and must stay unmounted.
export function Unfold({ open, children }: { open: boolean; children: () => ComponentChild }) {
    const panel = useRef<HTMLDivElement>(null);
    const [mounted, setMounted] = useState(open);
    useLayoutEffect(() => {
        const closing = !open && panel.current?.getAnimations()[0];
        if (!closing) {
            setMounted(open);
            return;
        }
        closing.onfinish = closing.oncancel = () => setMounted(false);
        return () => { closing.onfinish = closing.oncancel = null; };
    }, [open]);

    if (!open && !mounted) return null;
    return <div ref={panel} className={styles.fold} inert={!open} aria-hidden={!open}>
        <div>{children()}</div>
    </div>;
}
