import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import { useChatStore, type ChatState } from './chat.store';

type ChatStore = typeof useChatStore;

export const ChatStoreContext = createContext<ChatStore>(useChatStore);

export function useChatPanelStore<T>(selector: (state: ChatState) => T): T {
    return useContext(ChatStoreContext)(selector);
}

export function useChatPanelStoreApi(): ChatStore {
    return useContext(ChatStoreContext);
}
