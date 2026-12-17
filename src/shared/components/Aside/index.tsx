import { IconPanelRight } from '@/shared/icons/IconPanelRight';
import { IconSquarePen } from '@/shared/icons/IconSquarePen';
import styles from './Aside.module.scss';
import { useEffect } from 'preact/hooks';
import { useChatStore } from '@/shared/store/chat.store';
import { Chats } from './_/components/Chats';
import { ArchiveLink, useChatArchive } from './_/components/Chats/Archive';
import { AccountLimits } from './_/components/AccountLimits';
import { useUIStore } from '@/shared/store/ui.store';
import { IconSettings } from '@/shared/icons/IconSettings';
import { addModal } from '@/shared/store/modal.store';
import { ModalSettings, openUpdateDialog } from '@/shared/components/Modals/_/components/ModalSettings';
import { managed } from '@/shared/services/omp';
import { bindUpdateChecks, useUpdatesStore } from '@/shared/store/updates.store';
import { navigateToChat } from '@/shared/utils/navigation';
import { IconSearch } from '@/shared/icons/IconSearch';
import { useChatsStore } from '@/shared/store/chats.store';
import { IconClose } from '@/shared/icons/IconClose';

const MIN_SIDEBAR_WIDTH = 220;
const MAX_SIDEBAR_WIDTH = 480;

function setSidebarWidth(widthPx: number) {
    const clamped = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, Math.round(widthPx)));
    document.documentElement.style.setProperty('--sidebar-width', `${clamped}px`);
}

function getSidebarWidth(): number {
    const value = getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width').trim();
    return parseInt(value, 10);
}

function UpdateNotice() {
    const release = useUpdatesStore(s => s.automatic && s.release);
    const checking = useUpdatesStore(s => s.checking);
    const installed = useUpdatesStore(s => s.stage === 'restartFailed' || s.stage === 'ready');
    useEffect(bindUpdateChecks, []);
    if (!release) return null;

    const content = <>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 3v12m-5-5 5 5 5-5M4 16v2a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-2" />
        </svg>
        {installed ? 'Запустить' : 'Обновить'} <span>v{release.version}</span>
    </>;

    if (!managed) return (
        <a className={styles.update} href={release.url} target="_blank" rel="noopener noreferrer"
            aria-label={`Обновить до версии ${release.version} · Открыть релиз на GitHub`}>{content}</a>
    );
    return (
        <button className={styles.update} type="button"
            aria-label={installed ? `Запустить версию ${release.version}` : `Обновить до версии ${release.version}`}
            aria-haspopup="dialog" disabled={checking} onClick={openUpdateDialog}>{content}</button>
    );
}

export function Aside() {
    const isSidebarVisible = useUIStore(s => s.isSidebarVisible);
    const toggleSidebar = useUIStore(s => s.toggleSidebar);
    const isMobile = useUIStore(s => s.isMobile);
    const chats = useChatsStore(s => s.chats);
    const search = useChatsStore(s => s.searchQuery);
    const setSearch = useChatsStore(s => s.setSearchQuery);
    const archive = useChatArchive(chats, search, setSearch, 'omp:archivedChats');
    const activeId = useChatStore(s => s.chatId);

    const newChat = () => {
        archive.show(false);
        navigateToChat(null);
    };

    // Setup drag to resize
    useEffect(() => {
        const container = document.querySelector(`.${styles.splitterContainer}`) as HTMLElement | null;
        if (!container) return;

        let startX = 0;
        let startWidth = 0;
        let dragging = false;

        const onMouseMove = (e: MouseEvent) => {
            if (!dragging) return;
            const delta = e.clientX - startX;
            setSidebarWidth(startWidth + delta);
        };

        const stopDragging = () => {
            if (!dragging) return;
            dragging = false;
            document.body.classList.remove('resizing');
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', stopDragging);
        };

        const onMouseDown = (e: MouseEvent) => {
            // Only start drag on primary button
            if (e.button !== 0) return;
            dragging = true;
            startX = e.clientX;
            startWidth = getSidebarWidth();
            document.body.classList.add('resizing');
            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('mouseup', stopDragging);
        };

        container.addEventListener('mousedown', onMouseDown);
        return () => {
            container.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', stopDragging);
            document.body.classList.remove('resizing');
        };
    }, []);

    return (
        <aside className={styles.aside} inert={!isSidebarVisible}>
            <div className={styles.splitterContainer}>
                <div className={styles.splitter} />
            </div>
            <div className={styles.asideTop}>
                <div className={styles.createChatBlock}>
                    <button className={`${styles.chatButton} ${!activeId ? styles.active : ''}`} onClick={newChat}>
                        <IconSquarePen /> Новый чат
                    </button>
                    <button className={styles.iconButton} onClick={toggleSidebar}
                        aria-label="Скрыть боковую панель" title="Скрыть боковую панель">
                        <IconPanelRight />
                    </button>
                </div>
                <div className={styles.search}>
                    <div className={styles.searchLeft}>
                        <IconSearch />
                        <input type="text" placeholder={archive.open ? 'Поиск в архиве' : 'Поиск'}
                            aria-label={archive.open ? 'Поиск в архиве' : 'Поиск по чатам'} value={search}
                            onInput={event => setSearch(event.currentTarget.value)} />
                    </div>
                    {search && <button aria-label="Очистить поиск" onClick={() => setSearch('')}><IconClose size={18} /></button>}
                </div>
                <ArchiveLink archive={archive} />
                <Chats archive={archive} />
            </div>
            <div className={styles.asideBottom}>
                <UpdateNotice />
                {isSidebarVisible && <AccountLimits />}
                <button className={styles.profileButton} onClick={() => {
                    if (isMobile) useUIStore.getState().setSidebarVisible(false, false);
                    addModal(<ModalSettings />, { label: 'Настройки' });
                }}>
                    <IconSettings /> Настройки
                </button>
            </div>
        </aside>
    );
}