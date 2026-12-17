import { useEffect } from 'preact/hooks';
import { useChatStore } from '../store/chat.store';
import { useChatsStore } from '../store/chats.store';
import { subscribeEvents } from './useAskSSE';

export function useChatRouting() {
    const chatId = useChatStore(s => s.chatId);
    const cwd = useChatStore(s => s.cwd);
    const title = useChatsStore(s => s.chats.find(chat => chat.id === chatId)?.title);
    useEffect(() => {
        document.title = title ? `${title} · OMP` : 'OMP';
    }, [title]);
    useEffect(() => { void useChatStore.getState().loadModels(); }, [cwd]);

    useEffect(() => {
        const { open } = useChatStore.getState();
        const { fetchChats } = useChatsStore.getState();
        const syncFromUrl = () => {
            const linked = new URLSearchParams(location.search).get('session');
            let id = location.pathname.match(/^\/c\/([\w-]+)\/?$/)?.[1];
            if (!id && linked && /^[\w-]+$/.test(linked)) {
                id = linked;
                history.replaceState(null, '', `/c/${id}`);
            }
            void open(id ?? null, id ? undefined : history.state?.cwd);
            if (!id) void fetchChats();
        };
        syncFromUrl();
        let timer = 0;
        const disconnect = subscribeEvents({ kind: 'running' }, event => {
            if (event.type !== 'running' && event.type !== 'sessions-changed') return;
            const chats = useChatsStore.getState();
            const ids = event.runningSessionIds && new Set(event.runningSessionIds);
            const changed = ids && (chats.chats.some(chat => ids.has(chat.id) !== chat.loaded) ||
                event.runningSessions?.some(session => !chats.chats.some(chat => chat.id === session.id)));
            if (!timer && (event.type === 'sessions-changed' || event.refreshSessionList || changed || chats.error)) {
                timer = window.setTimeout(() => {
                    timer = 0;
                    void fetchChats();
                }, 200);
            }
        }, error => useChatsStore.setState({ error }));
        window.addEventListener('popstate', syncFromUrl);
        window.addEventListener('focus', fetchChats);
        return () => {
            disconnect();
            clearTimeout(timer);
            window.removeEventListener('popstate', syncFromUrl);
            window.removeEventListener('focus', fetchChats);
            void open(null);
        };
    }, []);
}
