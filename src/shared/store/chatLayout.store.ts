import { create } from 'zustand';
import { createChatStore } from './chat.store';

type LayoutSnapshot = {
    panels: ChatPanel[];
    columns: 2 | 3 | 4;
    direction: LayoutDirection;
    sizes: Record<string, number>;
    open: boolean;
};

export type LayoutDirection = 'vertical' | 'horizontal';
export type ChatPanel = { id: string; cwd: string };
export type ChatDrag =
    | { kind: 'chat'; panel: ChatPanel }
    | { kind: 'panel'; id: string };

export const CHAT_DND_TYPE = 'application/x-omp-chat';
export const CHAT_PANEL_DND_TYPE = 'application/x-omp-chat-panel';

const STORAGE_KEY = 'omp:chat-layout';
const panelStores = new Map<string, ReturnType<typeof createChatStore>>();

function validColumns(value: unknown): 2 | 3 | 4 {
    return value === 3 || value === 4 ? value : 2;
}

function validSizes(value: unknown): Record<string, number> {
    if (!value || typeof value !== 'object') return {};
    return Object.fromEntries(Object.entries(value).filter(([id, size]) =>
        typeof id === 'string' && id && typeof size === 'number' && Number.isFinite(size) && size > 0,
    ));
}

function readLayout(): LayoutSnapshot {
    try {
        const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as Partial<LayoutSnapshot> | null;
        const seen = new Set<string>();
        const panels = Array.isArray(value?.panels)
            ? value.panels.filter((panel): panel is ChatPanel => {
                if (!panel || typeof panel.id !== 'string' || typeof panel.cwd !== 'string' || seen.has(panel.id)) return false;
                seen.add(panel.id);
                return true;
            }).slice(0, 4)
            : [];
        return {
            panels,
            columns: validColumns(value?.columns),
            direction: value?.direction === 'horizontal' ? 'horizontal' : 'vertical',
            sizes: validSizes(value?.sizes),
            open: value?.open ?? panels.length > 1,
        };
    } catch {
        return { panels: [], columns: 2, direction: 'vertical', sizes: {}, open: false };
    }
}

function persist(state: LayoutSnapshot) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
        // Layout state remains usable when storage is disabled or full.
    }
}

export const useChatDragStore = create<{
    active: ChatDrag | null;
    begin: (drag: ChatDrag) => void;
    end: () => void;
}>(set => ({
    active: null,
    begin: active => set({ active }),
    end: () => set({ active: null }),
}));

export function beginChatDrag(drag: ChatDrag) {
    useChatDragStore.getState().begin(drag);
}

export function endChatDrag() {
    useChatDragStore.getState().end();
}

export function currentChatDrag() {
    return useChatDragStore.getState().active;
}

if (typeof window !== 'undefined') {
    const clearDrag = () => endChatDrag();
    window.addEventListener('dragend', clearDrag);
    window.addEventListener('drop', clearDrag);
    window.addEventListener('blur', clearDrag);
    window.addEventListener('pagehide', clearDrag);
    window.addEventListener('keydown', event => {
        if (event.key === 'Escape') clearDrag();
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') clearDrag();
    });
}

export const useChatLayoutStore = create<LayoutSnapshot & {
    addPanel: (panel: ChatPanel) => boolean;
    removePanel: (id: string) => void;
    clearPanels: () => void;
    reorderPanel: (id: string, beforeId: string) => void;
    setColumns: (columns: 2 | 3 | 4) => void;
    setDirection: (direction: LayoutDirection) => void;
    setWorkspaceOpen: (open: boolean) => void;
    setPanelSizes: (sizes: Record<string, number>, persistNow?: boolean) => void;
    movePanel: (id: string, beforeId: string | null) => void;
    swapPanels: (firstId: string, secondId: string) => void;
}>((set, get) => {
    const initial = readLayout();
    return {
        ...initial,
        addPanel(panel) {
            let added = false;
            set(state => {
                if (!panel.id || state.panels.some(item => item.id === panel.id) || state.panels.length >= 4) {
                    return state;
                }
                const panels = [...state.panels, panel];
                const open = true;
                persist({ panels, columns: state.columns, direction: state.direction, sizes: state.sizes, open });
                added = true;
                return { panels, open };
            });
            return added;
        },
        removePanel(id) {
            const drag = currentChatDrag();
            if (drag?.kind === 'panel' && drag.id === id) endChatDrag();
            void getChatPanelStore(id).getState().open(null);
            set(state => {
                const panels = state.panels.filter(panel => panel.id !== id);
                const sizes = { ...state.sizes };
                delete sizes[id];
                const open = panels.length > 1;
                persist({ panels, columns: state.columns, direction: state.direction, sizes, open });
                return { panels, sizes, open };
            });
        },
        clearPanels() {
            endChatDrag();
            const panels = get().panels;
            for (const panel of panels) void getChatPanelStore(panel.id).getState().open(null);
            set(state => {
                persist({ panels: [], columns: state.columns, direction: state.direction, sizes: {}, open: false });
                return { panels: [], sizes: {}, open: false };
            });
        },
        reorderPanel(id, beforeId) {
            get().movePanel(id, beforeId);
        },
        setColumns(columns) {
            set(state => {
                persist({ panels: state.panels, columns, direction: state.direction, sizes: state.sizes, open: state.open });
                return { columns };
            });
        },
        setDirection(direction) {
            set(state => {
                persist({ panels: state.panels, columns: state.columns, direction, sizes: state.sizes, open: state.open });
                return { direction };
            });
        },
        setWorkspaceOpen(open) {
            set(state => {
                const next = !!open && state.panels.length > 1;
                persist({ panels: state.panels, columns: state.columns, direction: state.direction, sizes: state.sizes, open: next });
                return next === state.open ? state : { open: next };
            });
        },
        setPanelSizes(sizes, persistNow = true) {
            set(state => {
                const valid = Object.fromEntries(Object.entries(sizes).filter(([, size]) => Number.isFinite(size) && size > 0));
                if (persistNow) persist({ panels: state.panels, columns: state.columns, direction: state.direction, sizes: valid, open: state.open });
                return { sizes: valid };
            });
        },
        movePanel(id, beforeId) {
            set(state => {
                const from = state.panels.findIndex(panel => panel.id === id);
                if (from < 0 || beforeId === id) return state;
                const panel = state.panels[from];
                const panels = state.panels.slice();
                panels.splice(from, 1);
                const target = beforeId ? panels.findIndex(item => item.id === beforeId) : panels.length;
                if (target < 0) return state;
                panels.splice(target, 0, panel);
                persist({ panels, columns: state.columns, direction: state.direction, sizes: state.sizes, open: state.open });
                return { panels };
            });
        },
        swapPanels(firstId, secondId) {
            set(state => {
                if (firstId === secondId) return state;
                const first = state.panels.findIndex(panel => panel.id === firstId);
                const second = state.panels.findIndex(panel => panel.id === secondId);
                if (first < 0 || second < 0) return state;
                const panels = state.panels.slice();
                [panels[first], panels[second]] = [panels[second], panels[first]];
                persist({ panels, columns: state.columns, direction: state.direction, sizes: state.sizes, open: state.open });
                return { panels };
            });
        },
    };
});

export function getChatPanelStore(id: string) {
    let store = panelStores.get(id);
    if (!store) {
        store = createChatStore();
        panelStores.set(id, store);
    }
    return store;
}

export function setChatDragData(dataTransfer: DataTransfer, panel: ChatPanel) {
    dataTransfer.effectAllowed = 'copy';
    dataTransfer.setData(CHAT_DND_TYPE, JSON.stringify(panel));
}

export function setChatPanelDragData(dataTransfer: DataTransfer, id: string) {
    dataTransfer.effectAllowed = 'move';
    dataTransfer.setData(CHAT_PANEL_DND_TYPE, id);
}

export function readChatDrag(dataTransfer: DataTransfer | null): ChatPanel | null {
    if (dataTransfer) {
        try {
            const value = JSON.parse(dataTransfer.getData(CHAT_DND_TYPE)) as Partial<ChatPanel>;
            if (typeof value.id === 'string' && typeof value.cwd === 'string') return { id: value.id, cwd: value.cwd };
        } catch {
            // Fall back to the in-memory session below.
        }
    }
    const active = currentChatDrag();
    return active?.kind === 'chat' ? active.panel : null;
}

export function readChatPanelDrag(dataTransfer: DataTransfer | null): string | null {
    const id = dataTransfer?.getData(CHAT_PANEL_DND_TYPE);
    if (id) return id;
    const active = currentChatDrag();
    return active?.kind === 'panel' ? active.id : null;
}
