import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Skeleton } from '@/shared/components/Skeleton';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { IconChevronRight } from '@/shared/icons/IconChevronRight';
import { IconClose } from '@/shared/icons/IconClose';
import { IconFolder } from '@/shared/icons/IconFolder';
import { IconSearch } from '@/shared/icons/IconSearch';
import { IconSuccess } from '@/shared/icons/IconSuccess';
import { errorText, request } from '@/shared/services/omp';
import { useChatStore } from '@/shared/store/chat.store';
import { folderName, pathKey, useChatsStore, workspaceFolders, type Folder } from '@/shared/store/chats.store';
import modal from '@/shared/components/Modals/_/components/ModalSettings/ModalSettings.module.scss';
import styles from './WorkspacePicker.module.scss';

type Directory = { name: string; path: string };
type Listing = { path: string; parentPath: string | null; directories: Directory[]; drives?: Directory[] };

function FolderRows({ browsing = false, visible = 0 }: { browsing?: boolean; visible?: number }) {
    return <div className={browsing ? styles.directories : undefined} role="status" aria-label="Загрузка папок">
        {[55, 37, 63, 47].map((width, i) => i >= Math.min(visible, 3) && <div key={width} className={styles.folderRow}>
            <Skeleton width={17} height={15} radius={4} />
            <div>
                <Skeleton width={`${width}%`} />
                {!browsing && <Skeleton width={`${width + 25}%`} height={9} />}
            </div>
        </div>)}
    </div>;
}

function WorkspaceList({ current, folders, choose, create }: {
    current: string; folders: Folder[]; choose: (path: string) => void; create: () => void;
}) {
    const loading = useChatsStore(s => s.loading || (!s.projects && !s.projectError));
    const error = useChatsStore(s => s.projectError);
    const retry = useChatsStore(s => s.fetchChats);
    const [search, setSearch] = useState('');
    const query = search.trim().toLowerCase();
    const results = query ? folders.filter(folder => folder.name.toLowerCase().includes(query) ||
        folder.path.toLowerCase().includes(query)) : folders;
    return <>
        <div className={`${modal.body} ${styles.body}`}>
            <label className={styles.search}>
                <IconSearch />
                <input type="search" placeholder="Поиск по названию или пути" aria-label="Поиск Workspace" value={search}
                    onInput={event => setSearch(event.currentTarget.value)} />
            </label>
            {error && <button className={modal.action} type="button" onClick={retry} title={error}>
                Не удалось обновить Workspace · Повторить
            </button>}
            <div className={styles.list} aria-label="Рабочие папки" role="group" aria-busy={loading}>
                {results.map(folder => <button key={folder.key} type="button" title={folder.path}
                    aria-pressed={folder.key === current} onClick={() => choose(folder.path)}>
                    <IconFolder />
                    <span><strong>{folder.name}</strong><small dir="rtl"><bdi dir="ltr">{folder.path}</bdi></small></span>
                    {folder.key === current && <IconSuccess />}
                </button>)}
                {loading ? <FolderRows visible={results.length} /> : !results.length && !error && <p role="status">Папки не найдены</p>}
            </div>
        </div>
        <footer className={modal.footer}>
            <button type="button" className={`${modal.action} ${styles.create}`} onClick={create}>
                <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M8 2v12M2 8h12" /></svg>
                Создать Workspace
            </button>
        </footer>
    </>;
}

function DirectoryList({ listing, browse }: { listing: Listing; browse: (path: string) => void }) {
    const { path, parentPath, drives, directories } = listing;
    const entries = drives ?? directories;
    const windows = /^[a-z]:[\\/]/i.test(path);
    return <div className={`${styles.list} ${styles.directories}`} role="group" aria-label="Выбор директории">
        {(parentPath || windows) && <button type="button" className={styles.up} onClick={() => browse(parentPath ?? '')}>
            <IconChevronRight />{parentPath ? 'На уровень выше' : 'Все диски'}
        </button>}
        {entries.map(entry => <button type="button" key={entry.path} title={entry.path} onClick={() => browse(entry.path)}>
            <IconFolder /><span>{entry.name}</span><IconChevronRight />
        </button>)}
        {!entries.length && <p role="status">{drives ? 'Нет доступных дисков' : 'Вложенных папок нет'}</p>}
    </div>;
}

function WorkspaceDialog({ current, close }: { current: string; close: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const directory = useRef<HTMLInputElement>(null);
    const [creating, setCreating] = useState(false);
    const [name, setName] = useState('');
    const [path, setPath] = useState('');
    const [listing, setListing] = useState<Listing>();
    const [busy, setBusy] = useState<'browse' | 'save' | null>(null);
    const [error, setError] = useState('');
    const cwd = path.trim();
    const key = cwd ? pathKey(cwd) : null;
    const chats = useChatsStore(s => s.chats);
    const projects = useChatsStore(s => s.projects);
    const folders = useMemo(() => workspaceFolders(chats, projects), [chats, projects]);
    const existing = folders.find(folder => folder.key === key);
    const folder = cwd && folderName(cwd);
    const saving = busy === 'save';

    useLayoutEffect(() => {
        const box = dialog.current!;
        box.showModal();
        return () => box.close();
    }, []);

    useLayoutEffect(() => {
        const input = directory.current;
        if (input && listing?.path) input.scrollLeft = input.scrollWidth;
    }, [listing, creating]);

    function choose(path: string, projectRoot = path) {
        const chat = useChatStore.getState();
        if (!dialog.current?.open || chat.chatId || chat.pending) return;
        history.replaceState({ cwd: path, projectRoot }, '', '/');
        if (chat.cwd !== path) {
            useChatStore.setState({ cwd: path, model: null, models: null, modelError: null, thinkingLevel: '', error: null });
        }
        close();
    }

    async function browse(target: string) {
        setBusy('browse');
        setError('');
        try {
            const result = await request<Listing>(target ? `cwd/browse?path=${encodeURIComponent(target)}` : 'cwd/browse');
            setListing(result);
            setPath(result.path);
        } catch (reason) {
            setError(`Не удалось открыть папку. ${errorText(reason)}`);
        } finally { setBusy(null); }
    }

    async function save() {
        if (busy || !cwd) return;
        if (!/^(?:[a-z]:[\\/]|\\\\|\/|~(?:\/|$))/i.test(cwd)) {
            setError('Укажите полный путь или выберите папку через «Обзор».');
            return;
        }
        setBusy('save');
        setError('');
        try {
            const projectRoot = await useChatsStore.getState().createWorkspace(cwd, name.trim());
            // OMP groups linked Git worktrees under one project, but the session belongs in the chosen checkout.
            choose(cwd.startsWith('~') ? projectRoot : cwd, projectRoot);
        } catch (reason) {
            const message = errorText(reason);
            setError(/directory does not exist|not a directory/i.test(message)
                ? 'Папка не найдена. Проверьте путь или выберите другую директорию.' : message);
        } finally { setBusy(null); }
    }

    return <dialog ref={dialog} className={styles.dialog} aria-label={creating ? 'Новый Workspace' : 'Выбор Workspace'}
        onCancel={event => { if (saving) event.preventDefault(); else close(); }}
        onClick={event => { if (!saving && event.target === event.currentTarget) close(); }}>
        <div className={`${modal.modal} ${styles.sheet}`} data-swipe-ignore="true">
            <header className={modal.header}>
                <h2>{creating ? 'Новый Workspace' : 'Выбор Workspace'}</h2>
                <button type="button" className={modal.close} aria-label="Закрыть" disabled={saving} onClick={close}>
                    <IconClose size={20} fill="currentColor" />
                </button>
            </header>
            {creating ? <form className={styles.form} onSubmit={event => { event.preventDefault(); void save(); }}>
                <div className={`${modal.body} ${styles.body}`}>
                    <label className={styles.field}>Название
                        <input autoFocus value={name} placeholder={existing?.name || folder || 'Название проекта'}
                            disabled={saving} onInput={event => setName(event.currentTarget.value)} />
                    </label>
                    <div className={styles.field}>
                        <label htmlFor="workspace-path">Директория</label>
                        <div className={styles.path}>
                            <input ref={directory} id="workspace-path" autoComplete="off" spellcheck={false}
                                value={path} title={cwd} disabled={!!busy}
                                placeholder="Полный путь к папке" onInput={event => {
                                    setPath(event.currentTarget.value);
                                    setListing(undefined);
                                    setError('');
                                }} />
                            <button type="button" className={modal.action} disabled={!!busy} onClick={() => void browse(cwd)}>
                                <IconFolder /> Обзор
                            </button>
                        </div>
                    </div>
                    {busy === 'browse' ? <FolderRows browsing /> :
                        listing && <DirectoryList listing={listing} browse={browse} />}
                    {error ? <p role="alert">{error}</p> : <p className={styles.hint} role="status">
                        {folder ? <>Папка чата: <strong>{folder}</strong></> : 'Выберите существующую папку или вставьте путь к ней.'}
                        {existing && name.trim() && existing.name !== name.trim() &&
                            <> · Название «{existing.name}» изменится и в OMP Web.</>}
                    </p>}
                </div>
                <footer className={`${modal.footer} ${styles.actions}`}>
                    <button type="button" className={modal.action} disabled={!!busy} onClick={() => { setCreating(false); setError(''); }}>Назад</button>
                    <button type="submit" className={`${modal.action} ${modal.primary}`} disabled={!!busy || !cwd}>
                        {saving ? 'Сохраняю…' : 'Создать и выбрать'}
                    </button>
                </footer>
            </form> : <WorkspaceList current={current} folders={folders} choose={choose} create={() => setCreating(true)} />}
        </div>
    </dialog>;
}

export function WorkspacePicker() {
    const cwd = useChatStore(s => s.cwd);
    const pending = useChatStore(s => s.pending);
    const current = pathKey(history.state?.cwd === cwd ? history.state.projectRoot ?? cwd : cwd);
    const projects = useChatsStore(s => s.projects);
    const loading = useChatsStore(s => !s.projects && !s.projectError);
    const name = projects?.find(project => pathKey(project.path) === current)?.alias || folderName(cwd);
    const [open, setOpen] = useState(false);
    return <>
        <button type="button" className={styles.trigger} title={cwd} aria-label={`Выбрать Workspace: ${name}`}
            aria-haspopup="dialog" aria-expanded={open} aria-busy={loading} disabled={pending} onClick={() => setOpen(true)}>
            <IconFolder />{loading ? <Skeleton width={82} /> : <span>{name}</span>}<IconChevronDown />
        </button>
        {open && <WorkspaceDialog current={current} close={() => setOpen(false)} />}
    </>;
}
