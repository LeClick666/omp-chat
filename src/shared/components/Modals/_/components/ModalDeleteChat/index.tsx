import { useState } from 'preact/hooks';
import { useModalStore } from '@/shared/store/modal.store';
import { useChatStore } from '@/shared/store/chat.store';
import { discardDraft } from '@/shared/hooks/usePromptDraft';
import { saveChatTitle, useChatsStore } from '@/shared/store/chats.store';
import { navigateToChat } from '@/shared/utils/navigation';
import { errorText, request } from '@/shared/services/omp';
import { IconClose } from '@/shared/icons/IconClose';
import styles from './ModalDeleteChat.module.scss';

export function ModalDeleteChat({ chatTitle, chatId }: { chatTitle: string; chatId: string }) {
    const close = useModalStore(s => s.closeTop);
    const [pending, setPending] = useState(false);
    const running = useChatStore(s => s.chatId === chatId && (s.pending || s.running));
    const deleteChat = () => {
        if (pending || running) return;
        setPending(true);
        const removed = useChatsStore.getState().removeChat(chatId);
        discardDraft(chatId);
        if (useChatStore.getState().chatId === chatId) navigateToChat(null);
        close();
        void request(`sessions/${encodeURIComponent(chatId)}`, 'DELETE').then(() => saveChatTitle(chatId, null), error => {
            if (removed) useChatsStore.getState().restoreChat(removed);
            useChatsStore.setState({ error: `Не удалось удалить чат: ${errorText(error)}` });
        });
    };
    return (
        <div className={styles.modalDeleteChat}>
            <div className={styles.header}>
                <div className={styles.headerLeft}><h1>Удалить чат?</h1></div>
                <button onClick={close} aria-label="Закрыть"><IconClose /></button>
            </div>
            <p>Сессия «<b>{chatTitle}</b>» будет удалена и из OMP Web. Это действие нельзя отменить.</p>
            <div className={styles.buttonsContainer}>
                <button onClick={close}>Отмена</button>
                <button className={styles.primaryButton} onClick={deleteChat} disabled={pending || running}>Удалить чат</button>
            </div>
        </div>
    );
}
