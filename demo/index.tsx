import { render } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ArchiveButton, ArchiveLink, useChatArchive } from '@/shared/components/Aside/_/components/Chats/Archive';
import { ChatEditButton } from '@/shared/components/Aside/_/components/Chats/ChatEditor';
import { ChatTitle } from '@/shared/components/ChatTitle';
import { Activity } from '@/shared/components/Chat/_/components/Activity';
import { Message } from '@/shared/components/Chat/_/components/Message';
import { TaskBoard } from '@/shared/components/Chat/_/components/TaskBoard';
import { ImagePreview } from '@/shared/components/ImagePreview';
import { Modals } from '@/shared/components/Modals';
import { ModalSettingsGeneral } from '@/shared/components/Modals/_/components/ModalSettings/_/components/ModalSettingsGeneral';
import { AttachedFiles } from '@/shared/components/PromptInput/_/components/AttachedFiles';
import { useSwipeGesture } from '@/shared/hooks/useSwipeGesture';
import { IconPaperclip } from '@/shared/icons/chat/IconPaperclip';
import { IconArrowUp } from '@/shared/icons/IconArrowUp';
import { IconClose } from '@/shared/icons/IconClose';
import { IconPanelRight } from '@/shared/icons/IconPanelRight';
import { IconSearch } from '@/shared/icons/IconSearch';
import { IconSettings } from '@/shared/icons/IconSettings';
import { IconSquarePen } from '@/shared/icons/IconSquarePen';
import { addModal } from '@/shared/store/modal.store';
import { useUIStore } from '@/shared/store/ui.store';
import { suggestions, taskPhases, useDemo } from './stories';
import '@/style.scss';
import aside from '@/shared/components/Aside/Aside.module.scss';
import settings from '@/shared/components/Modals/_/components/ModalSettings/ModalSettings.module.scss';
import prompt from '@/shared/components/PromptInput/PromptInput.module.scss';
import styles from './Demo.module.scss';

const repo = 'https://github.com/LeClick666/omp-chat';

function showSettings() {
    addModal(({ close }) => <section className={settings.modal}>
        <header className={settings.header}>
            <h2>Настройки</h2>
            <button className={settings.close} aria-label="Закрыть настройки" onClick={close}><IconClose size={18} /></button>
        </header>
        <div className={settings.body}>
            <ModalSettingsGeneral />
            <p className={styles.explanation}>В демо нет подключения к модели. Сообщения и фото остаются во вкладке до перезагрузки. В полной версии можно подключить своего провайдера через OMP Web.</p>
        </div>
    </section>, { label: 'Настройки' });
}

function Sidebar() {
    const [query, setQuery] = useState('');
    const { isMobile, isSidebarVisible, setSidebarVisible, toggleSidebar } = useUIStore();
    const { threads, active, select, rename } = useDemo();
    const archive = useChatArchive(threads, query, setQuery);
    const open = (id?: number) => {
        select(id);
        if (id === undefined) archive.show(false);
        else setQuery('');
        if (isMobile) setSidebarVisible(false, false);
        else document.querySelector<HTMLTextAreaElement>('#prompt')?.focus();
    };
    return <>
        {isMobile && isSidebarVisible && <button className={styles.shade} aria-label="Закрыть меню" onClick={() => setSidebarVisible(false, false)} />}
        <aside className={`${aside.aside} ${styles.sidebar}`} inert={!isSidebarVisible}>
            <div className={aside.asideTop}>
                <div className={aside.createChatBlock}>
                    <button className={aside.chatButton} onClick={() => open()}><IconSquarePen /> Новый чат</button>
                    <button className={aside.iconButton} aria-label="Скрыть боковую панель" onClick={toggleSidebar}><IconPanelRight /></button>
                </div>
                <label className={aside.search}><IconSearch />
                    <input type="search" aria-label={archive.open ? 'Поиск в архиве' : 'Поиск по чатам'}
                        placeholder={archive.open ? 'Поиск в архиве' : 'Поиск'} value={query} onInput={e => setQuery(e.currentTarget.value)} />
                </label>
                <ArchiveLink archive={archive} />
                <nav aria-label={archive.open ? 'Архив чатов' : 'Чаты'} className={styles.list}>
                    {archive.visible.map(t => <div key={t.id} className={styles.row}>
                        <button onClick={() => open(t.id)} aria-current={t.id === active ? 'page' : undefined}>
                            <ChatTitle title={t.title} />{t.busy && <i aria-label="Идёт работа" />}
                        </button>
                        {!!t.messages.length && <>
                            <ChatEditButton chat={t} save={changes => rename(t.id, changes)} className={styles.action} />
                            <ArchiveButton archive={archive} chat={t} className={styles.action} />
                        </>}
                    </div>)}
                    {!archive.visible.length && <p>Чаты не найдены</p>}
                </nav>
            </div>
            <div className={aside.asideBottom}>
                <a className={styles.source} href={repo} target="_blank" rel="noopener noreferrer">OMP Chat на GitHub <span aria-hidden="true">↗</span></a>
                <button className={aside.profileButton} onClick={showSettings}><IconSettings /> Настройки</button>
            </div>
        </aside>
    </>;
}

const formats = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
function Composer() {
    const file = useRef<HTMLInputElement>(null);
    const input = useRef<HTMLTextAreaElement>(null);
    const [error, setError] = useState('');
    const { threads, active, send, edit } = useDemo();
    const { busy, draft, files } = threads.find(t => t.id === active)!;
    useLayoutEffect(() => {
        const field = input.current!;
        field.style.height = 'auto';
        field.style.height = `${field.scrollHeight}px`;
    }, [draft]);
    useLayoutEffect(() => setError(''), [active]);
    function attach(list: FileList) {
        const images = Array.from(list).filter(f => formats.includes(f.type) && f.size <= 5 * 1024 * 1024);
        setError(images.length < list.length ? 'Выберите PNG, JPEG, GIF или WebP до 5 МБ.' : '');
        if (images.length) edit({ files: files.concat(images) });
    }
    function submit(suggestion?: string) {
        setError('');
        send(suggestion);
        input.current?.focus();
    }
    return <div className={styles.dock}>
        <div className={prompt.promptInput} onDragOver={e => e.preventDefault()} onDrop={e => {
            e.preventDefault();
            if (e.dataTransfer?.files.length) attach(e.dataTransfer.files);
        }}>
            {error && <span className={styles.error} role="alert">{error}</span>}
            <AttachedFiles files={files} remove={i => edit({ files: files.filter((_, n) => n !== i) })} disabled={false} />
            <textarea id="prompt" ref={input} rows={1} className={prompt.textarea} placeholder="Напишите сообщение…" aria-label="Сообщение"
                value={draft} onInput={e => edit({ draft: e.currentTarget.value })}
                onPaste={e => { if (e.clipboardData?.files.length) { e.preventDefault(); attach(e.clipboardData.files); } }}
                onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); }
                }} />
            <div className={prompt.promptInputBottom}>
                <div className={prompt.iconGroup}>
                    <input type="file" ref={file} multiple hidden accept={formats.join(',')} onChange={e => {
                        if (e.currentTarget.files) attach(e.currentTarget.files);
                        e.currentTarget.value = '';
                    }} />
                    <button className={prompt.button} aria-label="Прикрепить изображение" onClick={() => file.current?.click()}><IconPaperclip /></button>
                    {!draft && !files.length && suggestions.map(([label, text]) => <button key={label} className={styles.suggestion}
                        disabled={busy} title={text} onClick={() => submit(text)}>{label}</button>)}
                </div>
                <button className={prompt.buttonSend} aria-label="Отправить" disabled={busy || (!draft.trim() && !files.length)} onClick={() => submit()}><IconArrowUp /></button>
            </div>
        </div>
        <p>Готовые ответы · Переписка до перезагрузки</p>
    </div>;
}

function Demo() {
    useSwipeGesture();
    const { isSidebarVisible, toggleSidebar, isMobile } = useUIStore();
    const { threads, active } = useDemo();
    const { messages, busy, progress } = threads.find(t => t.id === active)!;
    const log = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const view = log.current!;
        const follow = () => { view.scrollTop = view.scrollHeight; };
        follow();
        const observer = new ResizeObserver(follow);
        observer.observe(view.firstElementChild!);
        return () => observer.disconnect();
    }, [active, messages]);
    return <>
        <Modals />
        <ImagePreview />
        <Sidebar />
        <main className={styles.page} inert={isMobile && isSidebarVisible}>
            <header className={styles.bar}>
                {!isSidebarVisible && <button aria-label="Показать боковую панель" onClick={toggleSidebar}><IconPanelRight /></button>}
                <strong>OMP Chat</strong><span>Демо без ИИ</span>
                <a href={`${repo}/releases/latest`} target="_blank" rel="noopener noreferrer">Скачать</a>
                {progress !== undefined && <TaskBoard key={`${active}-${messages.length}`} phases={taskPhases(progress)} running={busy} />}
            </header>
            <div className={styles.history} role="log" aria-label="Диалог" ref={log}>
                <div className={styles.transcript}>
                    {!messages.length && <h1>Что попробуем?</h1>}
                    {messages.map(item => <div key={item.id} className={`${styles.turn} ${item.role === 'assistant' && item.attachments.length === 3 ? styles.album : ''}`}>
                        <Message message={item} />
                    </div>)}
                    {busy && <Activity kind={progress !== undefined ? 'planning' : 'thinking'} />}
                </div>
            </div>
            <Composer />
        </main>
    </>;
}

const { isSidebarVisible, theme } = useUIStore.getState();
document.body.classList.toggle('sidebarHidden', !isSidebarVisible);
if (theme !== 'system') document.documentElement.classList.add(`theme-${theme}`);
render(<Demo />, document.getElementById('app')!);
