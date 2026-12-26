import { useChatStore } from '../store/chat.store';
import { useChatLayoutStore } from '../store/chatLayout.store';
import { useUIStore } from '../store/ui.store';

export function navigateToChat(id: string | null, cwd = useChatStore.getState().cwd) {
    const { isMobile, setSidebarVisible } = useUIStore.getState();
    if (isMobile) setSidebarVisible(false, false);
    const layout = useChatLayoutStore.getState();
    const inMultiChat = !!id && layout.panels.length > 1 && layout.panels.some(panel => panel.id === id);
    layout.setWorkspaceOpen(inMultiChat);
    const { chatId, open } = useChatStore.getState();
    if (id && id === chatId) return;
    if (id !== chatId) history.pushState(id ? null : { cwd }, '', id ? `/c/${encodeURIComponent(id)}` : '/');
    else if (!id) history.replaceState({ cwd }, '', '/');
    void open(id, cwd);
    if (!id) requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('#prompt')?.focus());
}
