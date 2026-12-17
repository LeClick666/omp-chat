import { useEffect, useLayoutEffect, useMemo, useState } from 'preact/hooks';
import { IconArchive } from '@/shared/icons/IconArchive';
import { IconChevronRight } from '@/shared/icons/IconChevronRight';
import styles from './Archive.module.scss';

type Item = { id: string | number; title: string; cwd?: string };
export type ArchiveView<T extends Item = Item> = {
    visible: T[];
    count: number;
    open: boolean;
    show: (open: boolean) => void;
    move: (id: Item['id']) => void;
};

function readIds(key?: string): Set<string> {
    if (key) {
        try {
            const ids = JSON.parse(localStorage.getItem(key) ?? '[]');
            if (Array.isArray(ids)) return new Set(ids.filter(id => typeof id === 'string'));
        } catch { /* Storage can be unavailable in private browsing. */ }
    }
    return new Set();
}

// Only the sidebar is filtered. OMP still owns all sessions, pins and running tasks.
export function useChatArchive<T extends Item>(items: T[], search: string, setSearch: (text: string) => void,
    storageKey?: string): ArchiveView<T> {
    const [ids, setIds] = useState(() => readIds(storageKey));
    const [open, setOpen] = useState(false);
    useEffect(() => {
        if (!storageKey) return;
        const sync = (event: StorageEvent) => {
            if (event.key === storageKey || event.key === null) setIds(readIds(storageKey));
        };
        window.addEventListener('storage', sync);
        return () => window.removeEventListener('storage', sync);
    }, [storageKey]);

    const count = useMemo(() => ids.size ? items.reduce((n, item) => n + Number(ids.has(String(item.id))), 0) : 0,
        [items, ids]);
    const query = search.trim().toLowerCase();
    const visible = useMemo(() => {
        if (!count && !query) return items;
        return items.filter(item => ids.has(String(item.id)) === open &&
            (!query || item.title.toLowerCase().includes(query) || item.cwd?.toLowerCase().includes(query)));
    }, [items, ids, count, open, query]);

    function show(value: boolean) {
        setSearch('');
        setOpen(value);
    }
    useLayoutEffect(() => {
        // The last item can also be restored in another tab or deleted in OMP.
        if (open && !count) show(false);
    }, [open, count]);

    function move(id: Item['id']) {
        const next = new Set(ids);
        if (open) next.delete(String(id));
        else next.add(String(id));
        setIds(next);
        if (!storageKey) return;
        try {
            if (next.size) localStorage.setItem(storageKey, JSON.stringify([...next]));
            else localStorage.removeItem(storageKey);
        } catch { /* Keep the archive usable in this tab. */ }
    }
    return { visible, count, open, show, move };
}

export function ArchiveLink({ archive }: { archive: ArchiveView }) {
    if (!archive.count) return null;
    const label = archive.open ? 'Вернуться ко всем чатам' : 'Архив';
    return <button type="button" className={styles.link} aria-label={label} title={label}
        aria-expanded={archive.open} onClick={() => archive.show(!archive.open)}>
        {archive.open ? <IconChevronRight /> : <IconArchive />}
        Архив <span>{archive.count}</span>
        {!archive.open && <IconChevronRight />}
    </button>;
}

export function ArchiveButton({ archive, chat, className }: { archive: ArchiveView; chat: Item; className: string }) {
    const label = archive.open ? 'Вернуть из архива' : 'Архивировать чат';
    return <button type="button" className={className} title={label} aria-label={`${label}: ${chat.title}`}
        onClick={() => archive.move(chat.id)}>
        <IconArchive crossed={archive.open} />
    </button>;
}
