import { useEffect } from 'preact/hooks';
import { useChatStore } from '../store/chat.store';
import { useChatLayoutStore } from '../store/chatLayout.store';
import { syncChatTitles, useChatsStore } from '../store/chats.store';
import { subscribeEvents } from './useAskSSE';
import { activeSessionIds } from '@/shared/utils/chatActivity';

// Resolve a deep link before the first render, not after painting the new-chat screen.
export function syncChatFromUrl() {
    const linked = new URLSearchParams(location.search).get('session');
    let id = location.pathname.match(/^\/c\/([\w-]+)\/?$/)?.[1];
    if (!id && linked && /^[\w-]+$/.test(linked)) {
        id = linked;
        history.replaceState(null, '', `/c/${id}`);
    }
    const layout = useChatLayoutStore.getState();
    const inMultiChat = !!id && layout.panels.length > 1 && layout.panels.some(panel => panel.id === id);
    layout.setWorkspaceOpen(inMultiChat);
    void useChatStore.getState().open(id ?? null, id ? undefined : history.state?.cwd);
    if (!id) void useChatsStore.getState().fetchChats();
}

export function useChatRouting() {
    const chatId = useChatStore(s => s.chatId);
    const resolving = useChatsStore(s => !!chatId && s.loading);
    const cwd = useChatStore(s => resolving ? null : s.cwd);
    const title = useChatsStore(s => s.chats.find(chat => chat.id === chatId)?.title);
    useEffect(() => {
        document.title = title ? `${title} · OMP` : 'OMP';
    }, [title]);
    useEffect(() => { if (cwd && !resolving) void useChatStore.getState().loadModels(); }, [cwd, resolving]);

    useEffect(() => {
        const { open } = useChatStore.getState();
        const { fetchChats } = useChatsStore.getState();
        let timer = 0;
        const disconnect = subscribeEvents({ kind: 'running' }, event => {
            if (event.type !== 'running' && event.type !== 'sessions-changed') return;
            const chats = useChatsStore.getState();
            const hasRunningData = event.runningSessionIds !== undefined || event.runningSessions !== undefined;
            const ids = hasRunningData ? activeSessionIds(event) : undefined;
            const changed = ids && (chats.chats.some(chat => ids.has(chat.id) !== chat.loaded) ||
                [...ids].some(id => !chats.chats.some(chat => chat.id === id)));
            if (!timer && (event.type === 'sessions-changed' || event.refreshSessionList || changed || chats.error)) {
                timer = window.setTimeout(() => {
                    timer = 0;
                    void fetchChats();
                }, 200);
            }
        }, error => useChatsStore.setState({ error }));
        window.addEventListener('popstate', syncChatFromUrl);
        window.addEventListener('focus', fetchChats);
        window.addEventListener('storage', syncChatTitles);
        return () => {
            disconnect();
            clearTimeout(timer);
            window.removeEventListener('popstate', syncChatFromUrl);
            window.removeEventListener('focus', fetchChats);
            window.removeEventListener('storage', syncChatTitles);
            void open(null);
        };
    }, []);
}
