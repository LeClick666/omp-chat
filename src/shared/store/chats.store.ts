import { create } from 'zustand';
import { errorText, request, workspace, type Session, type RunningSession } from '@/shared/services/omp';

export type ChatListItem = {
    id: string;
    cwd: string;
    title: string;
    loaded: boolean;
    lastActivity: number | null;
    pinOrder?: number;
};
type Folder = { key: string; path: string };
type Project = { path: string; hostId?: string };
type SessionList = {
    sessions: Session[];
    runningSessionIds: string[];
    runningSessions: RunningSession[];
    pinnedSessionIds?: string[];
};

type ChatsState = {
    chats: ChatListItem[];
    folders: Folder[];
    error: string | null;
    searchQuery: string;
    setSearchQuery: (query: string) => void;
    setPinned: (id: string, pinned: boolean) => Promise<void>;
    fetchChats: () => Promise<void>;
};

const pathKey = (path: string) => path.replaceAll('\\', '/').replace(/\/$/, '').toLowerCase();
export const folderName = (path: string) => /^[a-z]:[\\/]$/i.test(path) ? path : path.replace(/[\\/]$/, '').split(/[\\/]/).at(-1) || path;
const isLocal = (item: { hostId?: string }) => !item.hostId || item.hostId === 'local';

function buildList({ sessions, runningSessionIds, runningSessions, pinnedSessionIds }: SessionList, projects: Project[]) {
    const folders = new Map<string, Folder>();
    function addFolder(path: string) {
        const key = pathKey(path);
        if (!folders.has(key)) folders.set(key, { key, path });
    }
    addFolder(workspace);
    for (const project of projects) if (isLocal(project)) addFolder(project.path);

    const running = new Set(runningSessionIds);
    const pins = new Map(pinnedSessionIds?.map((id, index) => [id, index]));
    const chats: ChatListItem[] = [];
    const indexed = new Set<string>();
    function add(session: Session) {
        if (!isLocal(session) || !session.cwd || indexed.has(session.id)) return;
        indexed.add(session.id);
        const timestamp = session.lastMessageAt ?? session.modified ?? session.created;
        chats.push({
            id: session.id, cwd: session.cwd, loaded: running.has(session.id),
            pinOrder: pins.get(session.id),
            title: session.name?.trim() || session.firstMessage?.trim().slice(0, 120) || 'Новый чат',
            lastActivity: timestamp ? Date.parse(timestamp) : null,
        });
        addFolder(session.projectRoot || session.cwd);
    }
    for (const session of sessions) add(session);
    // New desktop sessions appear before OMP persists their first timestamp.
    for (const session of runningSessions) add(session);
    chats.sort((a, b) => a.pinOrder === b.pinOrder
        ? (b.lastActivity ?? Infinity) - (a.lastActivity ?? Infinity)
        : (a.pinOrder ?? Infinity) - (b.pinOrder ?? Infinity));
    return { chats, folders: Array.from(folders.values()) };
}

let fetching: Promise<void> | undefined;
export const useChatsStore = create<ChatsState>((set, get) => ({
    chats: [],
    folders: [],
    error: null,
    searchQuery: '',
    setSearchQuery: searchQuery => set({ searchQuery }),
    async setPinned(id, pinned) {
        await request(`sessions/${encodeURIComponent(id)}`, 'PATCH', { pinned });
        // A refresh already in flight may have read the order before the PATCH.
        if (fetching) await fetching;
        await get().fetchChats();
    },
    fetchChats() {
        return fetching ??= Promise.all([
            request<SessionList>('sessions'),
            request<{ projects: Project[] }>('projects').then(data => data.projects, error => {
                // Sessions carry the path even when listing saved (including empty) projects fails.
                set({ error: errorText(error) });
                return null;
            }),
        ]).then(([list, projects]) => {
            set({ ...buildList(list, projects ?? []), ...(projects && { error: null }) });
        }, error => set({ error: errorText(error) })).finally(() => { fetching = undefined; });
    },
}));
