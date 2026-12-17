import { memo } from 'preact/compat';
import { useState } from 'preact/hooks';
import styles from './StepText.module.scss';

const graphemes = new Intl.Segmenter();
const maxLetters = 144;

// Keep the same glyph nodes while tokens arrive. Once the wave reaches the
// end, replace them with one text node and animate only future additions.
export const StepText = memo(function StepText({ text, enter }: { text: string; enter: boolean }) {
    const [settled, setSettled] = useState(enter ? '' : text);
    if (text === settled || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return <>{text}</>;

    const prefix = text.startsWith(settled) ? settled : '';
    const tail = text.slice(prefix.length);
    const letters = [];
    for (const { index, segment } of graphemes.segment(tail)) {
        const last = letters.length === maxLetters - 1 || index + segment.length === tail.length;
        // Accelerate longer lines without rescheduling the existing letters.
        const delay = Math.min(letters.length * 6, 100 + letters.length * 1.6);
        letters.push(<span key={index} className={styles.letter} style={{ '--letter-delay': `${delay}ms` }}
            onAnimationEnd={last ? () => setSettled(text) : undefined}>{last ? tail.slice(index) : segment}</span>);
        if (last) break;
    }
    return <>{prefix}{letters}</>;
});
