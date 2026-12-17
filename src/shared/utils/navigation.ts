import { useChatStore } from '../store/chat.store';
import { useUIStore } from '../store/ui.store';

export function navigateToChat(id: string | null, cwd = useChatStore.getState().cwd) {
    const { isMobile, setSidebarVisible } = useUIStore.getState();
    if (isMobile) setSidebarVisible(false, false);
    const { chatId, open } = useChatStore.getState();
    if (id && id === chatId) return;
    if (id !== chatId) history.pushState(id ? null : { cwd }, '', id ? `/c/${encodeURIComponent(id)}` : '/');
    else if (!id) history.replaceState({ cwd }, '', '/');
    void open(id, cwd);
    if (!id) requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('#prompt')?.focus());
}
