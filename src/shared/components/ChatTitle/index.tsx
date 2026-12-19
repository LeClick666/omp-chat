import { memo } from 'preact/compat';
import styles from './ChatTitle.module.scss';

declare const __APPLE_EMOJI__: { size: number; points: Record<string, [number, number]> };
const emoji = __APPLE_EMOJI__;
const step = 100 / (emoji.size - 1);
const graphemes = new Intl.Segmenter('ru', { granularity: 'grapheme' });

export const ChatTitle = memo(function ChatTitle({ title, className }: { title: string; className?: string }) {
    const parts = [];
    let offset = 0;
    for (const { segment, index } of graphemes.segment(title)) {
        const point = emoji.points[segment];
        if (!point) continue;
        if (index > offset) parts.push(title.slice(offset, index));
        const [x, y] = point;
        parts.push(<span key={index} className={styles.emoji} role="img" aria-label={segment}
            style={{ backgroundSize: `${emoji.size * 100}%`, backgroundPosition: `${x * step}% ${y * step}%` }}>
            {segment}
        </span>);
        offset = index + segment.length;
    }
    return <span className={`${styles.title}${className ? ` ${className}` : ''}`} title={title}>
        {parts}{title.slice(offset)}
    </span>;
});
