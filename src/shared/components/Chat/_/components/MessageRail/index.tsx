import type { RefObject } from 'preact';
import { memo } from 'preact/compat';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ChatMessage, Entry } from '@/shared/store/streaming.store';
import styles from './MessageRail.module.scss';

type Props = {
    container: RefObject<HTMLDivElement>;
    messages: Entry[];
    submitted: ChatMessage | null;
    livePreview?: string;
    onJump: (atBottom: boolean) => void;
};

function title(role: ChatMessage['role'], text: string) {
    const preview = text.slice(0, 520).replace(/^\s*(?:#+\s+|```\w*\s*)/, '')
        .replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim();
    const suffix = text.length > 520 ? '…' : '';
    return `${role === 'user' ? 'Вы' : 'Ответ'}: ${preview || (text ? 'Код' : 'Изображение')}${suffix}`;
}

export const MessageRail = memo(function MessageRail({ container, messages, submitted, livePreview, onJump }: Props) {
    const items = useMemo(() => {
        const list: { role: ChatMessage['role']; label: string }[] = [];
        for (const entry of messages) {
            if (entry.role !== 'work') list.push({ role: entry.role, label: title(entry.role, entry.message) });
        }
        if (submitted) list.push({ role: 'user', label: title('user', submitted.message) });
        return list;
    }, [messages, submitted]);
    const live = livePreview !== undefined;
    const count = items.length + Number(live);
    const rail = useRef<HTMLElement>(null);
    const targets = useRef<NodeListOf<HTMLElement>>();
    const [active, setActive] = useState(count - 1);
    const previousActive = useRef<number | null>(null);
    const [preview, setPreview] = useState<{ label: string; role: ChatMessage['role']; left: number; top: number } | null>(null);
    const endSelection = useRef<number | null>(null);

    useLayoutEffect(() => {
        if (count < 2) return;
        previousActive.current = null;
        const root = container.current!;
        const content = root.firstElementChild as HTMLElement;
        const nodes = content.querySelectorAll<HTMLElement>('[data-chat-message]');
        targets.current = nodes;
        endSelection.current = null;
        let previous = root.scrollTop;
        function track() {
            const y = root.scrollTop;
            if (y < previous) endSelection.current = null;
            previous = y;
            if (root.scrollHeight - y - root.clientHeight <= 1) {
                setActive(endSelection.current ?? nodes.length - 1);
                return;
            }
            // Locate the message at the reading edge without measuring the entire transcript.
            const edge = y + 1;
            let start = 0, end = nodes.length;
            while (end - start > 1) {
                const mid = (start + end) >>> 1;
                if (nodes[mid].offsetTop <= edge) start = mid;
                else end = mid;
            }
            setActive(start);
        }
        const resize = new ResizeObserver(track);
        resize.observe(root);
        resize.observe(content);
        root.addEventListener('scroll', track, { passive: true });
        track();
        return () => {
            root.removeEventListener('scroll', track);
            resize.disconnect();
        };
    }, [container, items, live]);

    useLayoutEffect(() => {
        const nav = rail.current;
        const mark = nav?.children[active] as HTMLElement | undefined;
        if (!nav || !mark) return;
        const centered = mark.offsetTop - (nav.clientHeight - mark.offsetHeight) / 2;
        const maxScroll = Math.max(0, nav.scrollHeight - nav.clientHeight);
        const top = Math.max(0, Math.min(centered, maxScroll));
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const behavior = previousActive.current === null || reduced ? 'auto' : 'smooth';
        nav.scrollTo({ top, behavior });
        previousActive.current = active;
    }, [active, count]);

    if (count < 2) return null;
    function jump(index: number) {
        const root = container.current!;
        const node = targets.current![index];
        const top = node.offsetTop;
        // Several short messages can share the last reachable scroll position.
        endSelection.current = top >= root.scrollHeight - root.clientHeight - 1 ? index : null;
        setActive(index);
        onJump(endSelection.current !== null);
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        root.scrollTo({ top, behavior: reduced ? 'instant' : 'smooth' });
        if (!reduced) node.animate([{ opacity: .55 }, { opacity: 1 }], { duration: 540 });
    }

    function showPreview(event: MouseEvent | FocusEvent, role: ChatMessage['role'], label: string) {
        const button = event.currentTarget as HTMLButtonElement;
        const rect = button.getBoundingClientRect();
        const width = Math.min(320, window.innerWidth - 24);
        const height = Math.min(44, window.innerHeight * .12);
        const viewportLeft = Math.max(12, Math.min(window.innerWidth - width - 12, rect.left + (rect.width - width) / 2));
        const viewportTop = Math.max(12, Math.min(window.innerHeight - height - 12, rect.top + (rect.height - height) / 2));
        const containing = button.closest('main')?.getBoundingClientRect();
        setPreview({
            label,
            role,
            left: viewportLeft - (containing?.left ?? 0),
            top: viewportTop - (containing?.top ?? 0),
        });
    }

    function mark(index: number, role: ChatMessage['role'], label: string) {
        const distance = Math.min(Math.abs(index - active), 6);
        return <button key={index} type="button" className={styles.mark} data-role={role} data-distance={distance}
            aria-label={`Сообщение ${index + 1}. ${label}`} aria-current={index === active ? 'true' : undefined}
            tabIndex={index === active ? 0 : -1} onClick={() => jump(index)}
            onMouseEnter={event => showPreview(event, role, label)}
            onMouseLeave={() => setPreview(null)}
            onFocus={event => showPreview(event, role, label)}
            onBlur={() => setPreview(null)}>
        </button>;
    }
    return <>
        <nav ref={rail} className={styles.rail} aria-label="Навигация по сообщениям" aria-orientation="vertical"
        data-swipe-ignore="true" onKeyDown={event => {
            const button = event.target as HTMLButtonElement;
            const next = event.key === 'ArrowDown' ? button.nextElementSibling : event.key === 'ArrowUp' ? button.previousElementSibling
                : event.key === 'Home' ? event.currentTarget.firstElementChild : event.key === 'End' ? event.currentTarget.lastElementChild : null;
            if (next instanceof HTMLButtonElement) {
                event.preventDefault();
                next.focus();
            }
        }}>
            {items.map(({ role, label }, index) => mark(index, role, label))}
            {live && mark(items.length, 'assistant', title('assistant', livePreview))}
        </nav>
        {preview && <div className={styles.preview} data-role={preview.role} aria-hidden="true"
            style={{ left: `${preview.left}px`, top: `${preview.top}px` }}>
            {preview.label}
        </div>}
    </>;
});
