import { memo } from 'preact/compat';
import { useEffect, useLayoutEffect, useReducer, useState } from 'preact/hooks';
import { managed, updates } from '@/shared/services/omp';
import { useUpdatesStore } from '@/shared/store/updates.store';
import { useChatCompletions } from '@/shared/hooks/useChatCompletions';
import { useCompletionStore } from '@/shared/store/completion.store';
import { useChatStore } from '@/shared/store/chat.store';
import { useAskStore } from '@/shared/store/ask.store';
import { useChatsStore, type ChatListItem } from '@/shared/store/chats.store';
import { useUIStore } from '@/shared/store/ui.store';
import { navigateToChat } from '@/shared/utils/navigation';
import { addModal } from '@/shared/store/modal.store';
import { ModalDeleteChat } from '@/shared/components/Modals/_/components/ModalDeleteChat';
import { Skeleton } from '@/shared/components/Skeleton';
import { IconPin } from '@/shared/icons/IconPin';
import { IconTrash } from '@/shared/icons/IconTrash';
import { isChatWorking } from '@/shared/utils/chatActivity';
import { activityLabel } from './activity';
import { ArchiveButton, type ArchiveView } from './Archive';
import styles from './Chats.module.scss';

const exactTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeStyle: 'medium' });
declare const __APPLE_EMOJI__: { size: number; points: Record<string, [number, number]> };
const emoji = __APPLE_EMOJI__;
const step = 100 / (emoji.size - 1);
const graphemes = new Intl.Segmenter('ru', { granularity: 'grapheme' });

const ChatTitle = memo(function ChatTitle({ title }: { title: string }) {
    const parts = [];
    let offset = 0;
    for (const { segment, index } of graphemes.segment(title)) {
        const point = emoji.points[segment];
        if (!point) {
            if (segment.trim()) break;
            continue;
        }
        if (index > offset) parts.push(title.slice(offset, index));
        const [x, y] = point;
        parts.push(<span key={index} className={styles.emoji} role="img" aria-label={segment}
            style={{ backgroundSize: `${emoji.size * 100}%`, backgroundPosition: `${x * step}% ${y * step}%` }}>
            {segment}
        </span>);
        offset = index + segment.length;
    }
    return <span className={styles.title} title={title}>{parts}{title.slice(offset)}</span>;
});

const LastActivity = memo(function LastActivity({ timestamp }: { timestamp: number }) {
    const visible = useUIStore(s => s.isSidebarVisible);
    const [, tick] = useReducer((n: number) => n + 1, 0);
    const { text, next } = activityLabel(timestamp, Date.now());
    useEffect(() => {
        if (!visible || next === null) return;
        const timer = window.setTimeout(tick, Math.max(0, next - Date.now()));
        return () => clearTimeout(timer);
    }, [next, visible]);
    return <time dateTime={new Date(timestamp).toISOString()} title={`Последняя активность: ${exactTime.format(timestamp)}`}>{text}</time>;
});

function ChatStatus({ chat, running }: { chat: ChatListItem; running: boolean }) {
    const waiting = useAskStore(state => state.has(chat.id));
    if (waiting) return <span className={styles.ask} role="img" title="Ожидает ответа" aria-label="Ожидает ответа">?</span>;
    if (running) {
        return <span className={styles.running} role="img" title="Идёт работа" aria-label="Идёт работа" />;
    }
    return chat.lastActivity !== null ? <LastActivity timestamp={chat.lastActivity} /> : null;
}

const PinButton = memo(function PinButton({ chat }: { chat: ChatListItem }) {
    const [status, setStatus] = useState<'idle' | 'saving' | 'failed'>('idle');
    const pinned = chat.pinOrder !== undefined;
    const label = pinned ? 'Открепить чат' : 'Закрепить чат';

    async function toggle(button: HTMLButtonElement) {
        setStatus('saving');
        try {
            await useChatsStore.getState().setPinned(chat.id, !pinned);
            setStatus('idle');
            if (!pinned) requestAnimationFrame(() => button.scrollIntoView({ block: 'nearest' }));
        } catch {
            setStatus('failed');
        }
    }

    return <>
        <button type="button" className={styles.action} title={label} aria-label={`${label}: ${chat.title}`}
            aria-pressed={pinned} disabled={status === 'saving'} onClick={event => void toggle(event.currentTarget)}>
            <IconPin pinned={pinned} />
        </button>
        {status === 'failed' && <span role="alert" className={styles.pinError}>
            {pinned ? 'Не удалось открепить чат.' : 'Не удалось закрепить чат.'}
        </span>}
    </>;
});

const ChatRows = memo(function ChatRows() {
    return <div role="status" aria-label="Загрузка чатов" className={styles.placeholders}>
        {[62, 45, 70, 53, 39, 67, 55, 74, 47, 58, 36, 64].map((width, i) => (
            <div key={i}>
                <Skeleton width={`${width}%`} />
                <Skeleton width={i % 3 ? 30 : 21} height={9} />
            </div>
        ))}
    </div>;
});

export const Chats = ({ archive }: { archive: ArchiveView<ChatListItem> }) => {
    const activeId = useChatStore(s => s.chatId);
    const running = useChatStore(s => s.running);
    const busy = useChatCompletions();
    const chatsBusy = busy.size > 0;
    useLayoutEffect(() => {
        if (managed && updates) useUpdatesStore.setState({ chatsBusy });
    }, [chatsBusy]);
    const receipts = useCompletionStore(s => s.receipts);
    const searchQuery = useChatsStore(s => s.searchQuery);
    const error = useChatsStore(s => s.error);
    const loading = useChatsStore(s => s.loading);
    const fetchChats = useChatsStore(s => s.fetchChats);
    const { visible, open } = archive;

    return (
        <nav key={open ? 'archive' : 'chats'} className={styles.list} aria-label={open ? 'Архив чатов' : 'Чаты'}
            aria-busy={loading}>
            {loading && <ChatRows />}
            {!loading && error && <button className={styles.note} onClick={fetchChats}>{error} · Повторить</button>}
            {visible.map(chat => {
                const active = chat.id === activeId;
                const working = isChatWorking(chat.id, chat.loaded, busy, activeId, running);
                const unread = receipts.get(chat.id)?.unread;
                return (
                    <div key={chat.id} data-pinned={chat.pinOrder !== undefined || undefined}
                        className={`${styles.chat} ${active ? styles.active : ''} ${unread ? styles.unread : ''}`}>
                        <a href={`/c/${encodeURIComponent(chat.id)}`} aria-current={active ? 'page' : undefined}
                            aria-description={unread ? 'Новый ответ' : undefined}
                            onClick={event => {
                                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
                                event.preventDefault();
                                navigateToChat(chat.id, chat.cwd);
                            }}>
                            <ChatTitle title={chat.title} />
                            <ChatStatus chat={chat} running={working} />
                        </a>
                        <ArchiveButton archive={archive} chat={chat} className={`${styles.action} ${styles.archiveAction}`} />
                        <PinButton chat={chat} />
                        {!chat.loaded && !working && (
                            <button className={styles.action} aria-label={`Удалить чат: ${chat.title}`}
                                onClick={() => addModal(<ModalDeleteChat chatTitle={chat.title} chatId={chat.id} />)}>
                                <IconTrash />
                            </button>
                        )}
                    </div>
                );
            })}
            {!loading && !error && !visible.length && searchQuery.trim() && <div className={styles.note}>Ничего не найдено</div>}
        </nav>
    );
};
