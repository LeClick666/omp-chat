import type { RefObject } from 'preact';
import { memo } from 'preact/compat';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ChatMessage, Entry } from '@/shared/store/streaming.store';
import styles from './MessageRail.module.scss';

type Props = {
    container: RefObject<HTMLDivElement>;
    messages: Entry[];
    submitted: ChatMessage | null;
    onJump: (atBottom: boolean) => void;
};

type RailItem = {
    role: ChatMessage['role'];
    label: string;
    heading: string;
    body: string;
};

function cleanText(text: string) {
    return text.replace(/^\s*(?:#+\s+|```\w*\s*)/, '').replace(/\*\*|`/g, '').trim();
}

function title(role: ChatMessage['role'], text: string) {
    const compact = cleanText(text).replace(/\s+/g, ' ');
    const preview = compact.slice(0, 90);
    const suffix = compact.length > 90 ? '…' : '';
    return `${role === 'user' ? 'Вы' : 'Ответ'}: ${preview || (text ? 'Код' : 'Изображение')}${suffix}`;
}

function previewParts(text: string) {
    const clean = cleanText(text);
    const lines = clean.split(/\r?\n+/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
    let heading = lines.shift() || (text ? 'Код' : 'Изображение');
    let body = lines.join(' ');
    if (!body && heading.length > 72) {
        const splitAt = Math.max(heading.lastIndexOf(' ', 72), 40);
        body = heading.slice(splitAt).trim();
        heading = heading.slice(0, splitAt).trim();
    }
    return { heading, body };
}

function makeItem(role: ChatMessage['role'], text: string): RailItem {
    return { role, label: title(role, text), ...previewParts(text) };
}

function bandFor(index: number, active: number, count: number, userTail: boolean) {
    const selected = Math.min(Math.max(active, 0), Math.max(0, count - 1));
    if (userTail) {
        const start = Math.max(0, selected - 5);
        if (index >= start && index <= selected) {
            return { band: 'tail' as const, level: selected - index + 1 };
        }
        return { band: 'hidden' as const };
    }
    if (count <= 4) return { band: 'core' as const };
    const coreStart = Math.max(0, Math.min(selected - 1, count - 4));
    const coreEnd = coreStart + 4;
    if (index >= coreStart && index < coreEnd) return { band: 'core' as const };
    if (index >= coreStart - 2 && index < coreStart) {
        return { band: 'fade' as const, level: coreStart - index };
    }
    if (index >= coreEnd && index < coreEnd + 2) {
        return { band: 'fade' as const, level: index - coreEnd + 1 };
    }
    return { band: 'hidden' as const };
}

export const MessageRail = memo(function MessageRail({ container, messages, submitted, onJump }: Props) {
    const items = useMemo(() => {
        const list: RailItem[] = [];
        for (const entry of messages) {
            if (entry.role === 'user') list.push(makeItem(entry.role, entry.message));
        }
        if (submitted) list.push(makeItem('user', submitted.message));
        return list;
    }, [messages, submitted]);
    const count = items.length;
    const rail = useRef<HTMLElement>(null);
    const targets = useRef<NodeListOf<HTMLElement>>();
    const [active, setActive] = useState(count - 1);
    const userTail = active === count - 1 && items[count - 1]?.role === 'user';
    const [preview, setPreview] = useState<{ heading: string; body: string; role: ChatMessage['role']; left: number; top: number } | null>(null);
    const endSelection = useRef<number | null>(null);

    useLayoutEffect(() => {
        if (count < 2) return;
        const root = container.current!;
        const content = root.firstElementChild as HTMLElement;
        const nodes = content.querySelectorAll<HTMLElement>('[data-chat-message=\"user\"]');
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
    }, [container, items]);

    useLayoutEffect(() => {
        const nav = rail.current;
        const mark = nav?.children[active] as HTMLElement | undefined;
        if (!nav || !mark) return;
        const centered = mark.offsetTop - (nav.clientHeight - mark.offsetHeight) / 2;
        const maxScroll = Math.max(0, nav.scrollHeight - nav.clientHeight);
        const top = Math.max(0, Math.min(centered, maxScroll));
        nav.scrollTo({ top, behavior: 'auto' });
    }, [active, count]);

    function syncRail(nav: HTMLElement) {
        const children = Array.from(nav.children, child => child as HTMLElement);
        const maxScroll = nav.scrollHeight - nav.clientHeight;
        if (children.length < 2 || maxScroll <= 1) return;
        let selected: number;
        if (nav.scrollTop <= 1) {
            selected = 0;
        } else if (nav.scrollTop >= maxScroll - 1) {
            selected = children.length - 1;
        } else {
            const center = nav.scrollTop + nav.clientHeight / 2;
            let start = 0;
            let end = children.length;
            while (end - start > 1) {
                const mid = (start + end) >>> 1;
                const child = children[mid];
                if (child.offsetTop + child.offsetHeight / 2 <= center) start = mid;
                else end = mid;
            }
            const next = Math.min(start + 1, children.length - 1);
            const startDistance = Math.abs(center - (children[start].offsetTop + children[start].offsetHeight / 2));
            const nextDistance = Math.abs(center - (children[next].offsetTop + children[next].offsetHeight / 2));
            selected = startDistance <= nextDistance ? start : next;
        }
        setActive(current => current === selected ? current : selected);
    }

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

    function showPreview(event: MouseEvent | FocusEvent, role: ChatMessage['role'], heading: string, body: string) {
        const button = event.currentTarget as HTMLButtonElement;
        const rect = button.getBoundingClientRect();
        const width = Math.min(302, window.innerWidth - 24);
        const height = Math.min(98, window.innerHeight - 24);
        const maxLeft = Math.max(12, window.innerWidth - width - 12);
        const maxTop = Math.max(12, window.innerHeight - height - 12);
        const viewportLeft = Math.max(12, Math.min(maxLeft, rect.left - width - 24));
        const viewportTop = Math.max(12, Math.min(maxTop, rect.top + (rect.height - height) / 2));
        const containing = button.closest('main')?.getBoundingClientRect();
        setPreview({
            heading,
            body,
            role,
            left: viewportLeft - (containing?.left ?? 0),
            top: viewportTop - (containing?.top ?? 0),
        });
    }

    function mark(index: number, item: RailItem) {
        const { role, label, heading, body } = item;
        const distance = Math.min(Math.abs(index - active), 6);
        const band = bandFor(index, active, count, userTail);
        return <button key={index} type="button" className={styles.mark} data-role={role}
            data-distance={distance} data-band={band.band} data-fade-level={band.level}
            aria-label={`Сообщение ${index + 1}. ${label}`} aria-current={index === active ? 'true' : undefined}
            tabIndex={index === active ? 0 : -1} onClick={() => jump(index)}
            onMouseEnter={event => showPreview(event, role, heading, body)}
            onMouseLeave={() => setPreview(null)}
            onFocus={event => showPreview(event, role, heading, body)}
            onBlur={() => setPreview(null)}>
        </button>;
    }
    return <>
        <nav ref={rail} className={styles.rail} aria-label="Навигация по сообщениям" aria-orientation="vertical"
        data-swipe-ignore="true" onScroll={event => syncRail(event.currentTarget as HTMLElement)} onKeyDown={event => {
            const button = event.target as HTMLButtonElement;
            const next = event.key === 'ArrowDown' ? button.nextElementSibling : event.key === 'ArrowUp' ? button.previousElementSibling
                : event.key === 'Home' ? event.currentTarget.firstElementChild : event.key === 'End' ? event.currentTarget.lastElementChild : null;
            if (next instanceof HTMLButtonElement) {
                event.preventDefault();
                next.focus();
            }
        }}>
            {items.map((item, index) => mark(index, item))}
        </nav>
        {preview && <div className={styles.preview} data-role={preview.role} aria-hidden="true"
            style={{ left: `${preview.left}px`, top: `${preview.top}px` }}>
            <strong className={styles.previewHeading}>{preview.heading}</strong>
            {preview.body && <span className={styles.previewBody}>{preview.body}</span>}
        </div>}
    </>;
});
