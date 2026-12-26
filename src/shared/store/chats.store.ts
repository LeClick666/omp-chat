import { create } from 'zustand';
import { errorText, request, workspace, type Session, type RunningSession } from '@/shared/services/omp';
import { activeSessionIds } from '@/shared/utils/chatActivity';
import { displayChatTitle, type ChatTitleOverride } from '@/shared/utils/chatTitle';

export type ChatListItem = {
    id: string;
    cwd: string;
    projectRoot?: string;
    originalTitle: string;
    title: string;
    loaded: boolean;
    lastActivity: number | null;
    pinOrder?: number;
};
type RemovedChat = { chat: ChatListItem; index: number };
export type Folder = { key: string; path: string; name: string };
type Project = { path: string; alias?: string; hostId?: string; poolId?: string };
type SessionList = {
    sessions: Session[];
    runningSessionIds: string[];
    runningSessions: RunningSession[];
    pinnedSessionIds?: string[];
};

type ChatsState = {
    chats: ChatListItem[];
    loading: boolean;
    projects: Project[] | null;
    projectError: string | null;
    error: string | null;
    searchQuery: string;
    setSearchQuery: (query: string) => void;
    setPinned: (id: string, pinned: boolean) => Promise<void>;
    createWorkspace: (cwd: string, name: string) => Promise<string>;
    removeChat: (id: string) => RemovedChat | null;
    restoreChat: (removed: RemovedChat) => void;
    fetchChats: () => Promise<void>;
};

export function pathKey(path: string) {
    const normalized = path.replaceAll('\\', '/').replace(/\/+$/, '');
    return /^(?:[a-z]:|\/\/)/i.test(normalized) ? normalized.toLowerCase() : normalized;
}
export const folderName = (path: string) => /^[a-z]:[\\/]$/i.test(path) ? path : path.replace(/[\\/]$/, '').split(/[\\/]/).at(-1) || path;
const isLocal = (item: { hostId?: string }) => !item.hostId || item.hostId === 'local';

export function workspaceFolders(chats: ChatListItem[], projects: Project[] | null) {
    const folders = new Map<string, Folder>();
    function addFolder(path: string, alias?: string) {
        const key = pathKey(path);
        if (alias || !folders.has(key)) folders.set(key, { key, path, name: alias || folderName(path) });
    }
    addFolder(workspace);
    for (const project of projects ?? []) addFolder(project.path, project.alias);
    for (const chat of chats) addFolder(chat.projectRoot || chat.cwd);
    return Array.from(folders.values());
}

const titlesKey = 'omp:chatTitles';

function readChatTitles() {
    const titles = new Map<string, ChatTitleOverride>();
    try {
        const saved = JSON.parse(localStorage.getItem(titlesKey) ?? '{}');
        for (const [id, value] of Object.entries<ChatTitleOverride>(saved)) {
            if (value && (value.name === undefined || typeof value.name === 'string') &&
                (value.icon === undefined || typeof value.icon === 'string')) titles.set(id, value);
        }
    } catch { /* Local storage may be unavailable. */ }
    return titles;
}

let localTitles = readChatTitles();

function applyChatTitles(titles: Map<string, ChatTitleOverride>) {
    localTitles = titles;
    useChatsStore.setState(({ chats }) => ({
        chats: chats.map(chat => {
            const title = displayChatTitle(chat.originalTitle, titles.get(chat.id));
            return title === chat.title ? chat : { ...chat, title };
        }),
    }));
}

export function syncChatTitles(event: StorageEvent) {
    if (event.key === titlesKey || event.key === null) applyChatTitles(readChatTitles());
}

export function saveChatTitle(id: string, changes: ChatTitleOverride | null) {
    const titles = readChatTitles();
    if (changes) titles.set(id, changes);
    else if (!titles.delete(id) && !localTitles.has(id)) return true;
    try {
        if (titles.size) localStorage.setItem(titlesKey, JSON.stringify(Object.fromEntries(titles)));
        else localStorage.removeItem(titlesKey);
    } catch {
        return false;
    }
    applyChatTitles(titles);
    return true;
}

function buildList({ sessions, runningSessionIds, runningSessions, pinnedSessionIds }: SessionList) {
    const running = activeSessionIds({ runningSessionIds, runningSessions });
    const pins = new Map(pinnedSessionIds?.map((id, index) => [id, index]));
    const chats: ChatListItem[] = [];
    const indexed = new Set<string>();
    function add(session: Session) {
        if (!isLocal(session) || !session.cwd || indexed.has(session.id) || deletedChatIds.has(session.id)) return;
        indexed.add(session.id);
        const timestamp = session.lastMessageAt ?? session.modified ?? session.created;
        const originalTitle = session.name?.trim() || session.firstMessage?.trim().slice(0, 120) || 'Новый чат';
        chats.push({
            id: session.id, cwd: session.cwd, projectRoot: session.projectRoot, loaded: running.has(session.id),
            pinOrder: pins.get(session.id),
            originalTitle, title: displayChatTitle(originalTitle, localTitles.get(session.id)),
            lastActivity: timestamp ? Date.parse(timestamp) : null,
        });
    }
    for (const session of sessions) add(session);
    // New desktop sessions appear before OMP persists their first timestamp.
    for (const session of runningSessions) add(session);
    chats.sort((a, b) => a.pinOrder === b.pinOrder
        ? (b.lastActivity ?? Infinity) - (a.lastActivity ?? Infinity)
        : (a.pinOrder ?? Infinity) - (b.pinOrder ?? Infinity));
    return chats;
}

let fetching: Promise<void> | undefined;
let fetchingProjects: Promise<void> | undefined;
const deletedChatIds = new Set<string>();

export const useChatsStore = create<ChatsState>((set, get) => ({
    chats: [],
    loading: true,
    projects: null,
    projectError: null,
    error: null,
    searchQuery: '',
    setSearchQuery: searchQuery => set({ searchQuery }),
    async setPinned(id, pinned) {
        await request(`sessions/${encodeURIComponent(id)}`, 'PATCH', { pinned });
        // A refresh already in flight may have read the order before the PATCH.
        if (fetching) await fetching;
        await get().fetchChats();
    },
    removeChat(id) {
        const current = get().chats;
        const index = current.findIndex(chat => chat.id === id);
        if (index < 0) return null;
        const removed = { chat: current[index], index };
        deletedChatIds.add(id);
        set({ chats: current.filter(chat => chat.id !== id) });
        return removed;
    },
    restoreChat(removed) {
        deletedChatIds.delete(removed.chat.id);
        set(state => {
            if (state.chats.some(chat => chat.id === removed.chat.id)) return state;
            const chats = state.chats.slice();
            const { chat } = removed;
            const title = displayChatTitle(chat.originalTitle, localTitles.get(chat.id));
            chats.splice(Math.min(removed.index, chats.length), 0, { ...chat, title });
            return { chats };
        });
    },
    async createWorkspace(cwd, name) {
        // POST checks the directory and restores hidden projects. OMP saves display names separately.
        const { project } = await request<{ project: Project }>('projects', 'POST', { cwd });
        const { path } = project;
        if (name && name !== project.alias) {
            if (project.alias && pathKey(path) !== pathKey(cwd)) {
                throw new Error(`Это папка Workspace «${project.alias}». Оставьте название пустым, чтобы не переименовывать основной проект.`);
            }
            try {
                await request('projects', 'PATCH', { cwd: path, alias: name });
            } catch (error) {
                void get().fetchChats();
                throw new Error(`Папка добавлена, но название не сохранено. ${errorText(error)}`);
            }
        }
        const key = pathKey(path);
        if (fetchingProjects) await fetchingProjects;
        set(({ projects }) => ({
            projects: [{ ...project, alias: name || project.alias }, ...(projects ?? []).filter(item => pathKey(item.path) !== key)],
        }));
        return path;
    },
    fetchChats() {
        // Opening a session needs its cwd, not the slower registry of saved workspaces.
        if (get().projectError) set({ projectError: null });
        fetchingProjects ??= request<{ projects: Project[] }>('projects').then(
            data => set({ projects: data.projects.filter(p => isLocal(p) && !p.poolId) }),
            error => set({ projectError: errorText(error) }),
        ).finally(() => { fetchingProjects = undefined; });

        if (get().error && !get().chats.length) set({ loading: true, error: null });
        return fetching ??= request<SessionList>('sessions').then(
            list => set({ chats: buildList(list), loading: false, error: null }),
            error => set({ loading: false, error: errorText(error) }),
        ).finally(() => { fetching = undefined; });
    },
}));
