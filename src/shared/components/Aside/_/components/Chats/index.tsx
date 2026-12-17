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
import { IconPin } from '@/shared/icons/IconPin';
import { IconTrash } from '@/shared/icons/IconTrash';
import { activityLabel } from './activity';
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

export const Chats = () => {
    const activeId = useChatStore(s => s.chatId);
    const running = useChatStore(s => s.running);
    const busy = useChatCompletions();
    const chatsBusy = busy.size > 0;
    useLayoutEffect(() => {
        if (managed && updates) useUpdatesStore.setState({ chatsBusy });
    }, [chatsBusy]);
    const receipts = useCompletionStore(s => s.receipts);
    const { chats, searchQuery, error, fetchChats } = useChatsStore();
    const query = searchQuery.trim().toLowerCase();
    const visible = query ? chats.filter(c => c.title.toLowerCase().includes(query) || c.cwd.toLowerCase().includes(query)) : chats;

    return (
        <nav className={styles.list} aria-label="Чаты">
            {error && <button className={styles.note} onClick={fetchChats}>{error} · Повторить</button>}
            {visible.map(chat => {
                const active = chat.id === activeId;
                const working = busy.has(chat.id) || (active && running);
                const unread = receipts.get(chat.id)?.unread;
                return (
                    <div key={chat.id} data-pinned={chat.pinOrder !== undefined || undefined}
                        className={`${styles.chat} ${active ? styles.active : ''} ${unread ? styles.unread : ''}`}>
                        <a href={`/c/${encodeURIComponent(chat.id)}`} aria-current={active ? 'page' : undefined}
                            onClick={event => {
                                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
                                event.preventDefault();
                                navigateToChat(chat.id, chat.cwd);
                            }}>
                            {unread && <span className={styles.dot} role="img" aria-label="Новый ответ" title="Новый ответ" />}
                            <ChatTitle title={chat.title} />
                            <ChatStatus chat={chat} running={working} />
                        </a>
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
            {!visible.length && query && <div className={styles.note}>Ничего не найдено</div>}
        </nav>
    );
};
