import { useRef } from 'preact/hooks';
import { TaskBoard } from '@/shared/components/Chat/_/components/TaskBoard';
import { Chat } from '@/shared/components/Chat';
import { PromptInput } from '@/shared/components/PromptInput';
import { ModelSwitcher } from '@/shared/components/ModelSwitcher';
import { Skeleton } from '@/shared/components/Skeleton';
import { useChatsStore } from '@/shared/store/chats.store';
import FaultyTerminal from '@/shared/components/BGEffect';
import { useChatRouting } from '@/shared/hooks/useChatRouting';
import { useDarkMode } from '@/shared/hooks/useDarkMode';
import { useChatStore } from '@/shared/store/chat.store';
import { useUIStore } from '@/shared/store/ui.store';
import { IconPanelRight } from '@/shared/icons/IconPanelRight';
import { IconSquarePen } from '@/shared/icons/IconSquarePen';
import { IconClose } from '@/shared/icons/IconClose';
import { navigateToChat } from '@/shared/utils/navigation';
import { IconFolder } from '@/shared/icons/IconFolder';
import { WorkspacePicker } from './_/components/WorkspacePicker';
import { LinearBlur } from './_/components/LinearBlur';
import styles from './Home.module.scss';

function ChatDirectory() {
    const cwd = useChatStore(s => s.chatId ? s.cwd : null);
    const loading = useChatsStore(s => s.loading);
    return cwd && <div className={styles.workspace} title={loading ? undefined : cwd} aria-busy={loading}>
        <IconFolder />{loading ? <Skeleton width={176} /> : <span dir="rtl"><bdi dir="ltr">{cwd}</bdi></span>}
    </div>;
}

function Tasks() {
    const plan = useChatStore(s => s.taskPlan);
    const running = useChatStore(s => s.running && !s.compacting);
    return plan && <TaskBoard key={`${plan.id}:${running}`} phases={plan.phases} running={running} />;
}

function TopNavigation() {
    const toggleSidebar = useUIStore(s => s.toggleSidebar);
    const isSidebarVisible = useUIStore(s => s.isSidebarVisible);
    return (
        <div className={styles.topNavigation}>
            {!isSidebarVisible && (
                <div className={styles.topNavigation__leftIcons}>
                    <button onClick={toggleSidebar} aria-label="Показать боковую панель"><IconPanelRight /></button>
                    <button onClick={() => navigateToChat(null)} aria-label="Новый чат"><IconSquarePen /></button>
                </div>
            )}
            <ModelSwitcher />
            <ChatDirectory />
            <Tasks />
        </div>
    );
}

function ChatAlert() {
    const error = useChatStore(s => s.error);
    const connectionError = useChatStore(s => s.connectionError);
    const id = useChatStore(s => s.chatId);
    const open = useChatStore(s => s.open);
    if (!connectionError && !error) return null;
    return (
        <div role="alert" className={styles.alertContainer}>
            <span>{connectionError || error}</span>
            {connectionError ? <button onClick={() => open(id)}>Подключиться</button> : (
                <button aria-label="Закрыть ошибку" onClick={() => useChatStore.setState({ error: null })}><IconClose size={18} /></button>
            )}
        </div>
    );
}

export function Home() {
    useChatRouting();
    const id = useChatStore(s => s.chatId);
    const revision = useChatStore(s => s.revision);
    const animate = useChatStore(s => s.shouldAnimateChat);
    const dark = useDarkMode();
    const sendOrigin = useRef<DOMRect>(null);
    return (
        <main className={styles.page}>
            <TopNavigation />
            <LinearBlur steps={6} strength={48} tint="var(--background-color)" className={styles.linearBlur} />
            {!id && <FaultyTerminal tint={dark ? '#fff' : '#000'} brightness={1} />}
            {id && <Chat key={id} sendOrigin={sendOrigin} />}
            <div className={`${styles.centeredHelloBlock} ${id ? styles.onBottom : ''} ${animate ? styles.animated : ''}`}
                onAnimationEnd={event => {
                    if (event.target === event.currentTarget) useChatStore.setState({ shouldAnimateChat: false });
                }}>
                {!id && <div className={styles.helloBlock}>
                    <div className={styles.h1Container}><h1>Чем помочь?</h1></div>
                    <WorkspacePicker />
                </div>}
                <div className={styles.promptInputContainer}>
                    <ChatAlert />
                    <PromptInput key={revision} sendOrigin={sendOrigin} />
                </div>
            </div>
            {!id && <span className={styles.caption}>ИИ может допускать ошибки. Проверяйте важную информацию.</span>}
        </main>
    );
}
