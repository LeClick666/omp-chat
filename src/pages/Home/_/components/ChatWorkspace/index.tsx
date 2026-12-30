import { useEffect, useRef, useState } from 'preact/hooks';
import { Chat } from '@/shared/components/Chat';
import { ChatTitle } from '@/shared/components/ChatTitle';
import { PromptInput } from '@/shared/components/PromptInput';
import { ChatStoreContext } from '@/shared/store/chatContext';
import {
    CHAT_DND_TYPE,
    CHAT_PANEL_DND_TYPE,
    beginChatDrag,
    endChatDrag,
    getChatPanelStore,
    readChatDrag,
    readChatPanelDrag,
    useChatDragStore,
    useChatLayoutStore,
    type ChatPanel,
    type LayoutDirection,
} from '@/shared/store/chatLayout.store';
import { useChatsStore } from '@/shared/store/chats.store';
import { IconClose } from '@/shared/icons/IconClose';
import { IconPanelRight } from '@/shared/icons/IconPanelRight';
import { useUIStore } from '@/shared/store/ui.store';
import styles from './ChatWorkspace.module.scss';

type DropPreview = {
    targetId: string | null;
    side: 'before' | 'after' | 'append';
    kind: 'chat' | 'panel';
    direction: LayoutDirection;
    placement: 'insert' | 'swap';
};

function previewFor(event: DragEvent, kind: DropPreview['kind'], currentDirection: LayoutDirection): DropPreview {
    const panel = event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-chat-panel]')
        : null;
    if (!panel) return { targetId: null, side: 'append', kind, direction: currentDirection, placement: 'insert' };

    const rect = panel.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height)));
    const edges: { distance: number; side: 'before' | 'after'; direction: LayoutDirection }[] = [
        { distance: x, side: 'before', direction: 'vertical' },
        { distance: 1 - x, side: 'after', direction: 'vertical' },
        { distance: y, side: 'before', direction: 'horizontal' },
        { distance: 1 - y, side: 'after', direction: 'horizontal' },
    ];
    const edge = edges.reduce((nearest, current) => current.distance < nearest.distance ? current : nearest);
    const placement = edge.distance <= .28 ? 'insert' : 'swap';
    return {
        targetId: panel.dataset.chatPanel ?? null,
        side: placement === 'swap' ? 'after' : edge.side,
        kind,
        direction: placement === 'swap' ? currentDirection : edge.direction,
        placement,
    };
}

function samePreview(a: DropPreview | null, b: DropPreview) {
    return a?.targetId === b.targetId && a.side === b.side && a.kind === b.kind
        && a.direction === b.direction && a.placement === b.placement;
}

function ChatPanelView({ panel, dropSide, dropDirection, dropPlacement }: {
    panel: ChatPanel;
    dropSide?: 'before' | 'after';
    dropDirection?: LayoutDirection;
    dropPlacement?: 'insert' | 'swap';
}) {
    const store = getChatPanelStore(panel.id);
    const removePanel = useChatLayoutStore(state => state.removePanel);
    const title = useChatsStore(state => state.chats.find(chat => chat.id === panel.id)?.title) || `Чат ${panel.id.slice(0, 8)}`;
    const dragging = useChatDragStore(state => state.active?.kind === 'panel' && state.active.id === panel.id);
    const sendOrigin = useRef<DOMRect>(null);
    const dragPreview = useRef<HTMLElement>(null);

    const startPanelDrag = (event: DragEvent) => {
        const target = event.target;
        if (target instanceof Element && target.closest('button, input, textarea, select, [role="button"]')) {
            event.preventDefault();
            return;
        }
        if (!event.dataTransfer) return;
        beginChatDrag({ kind: 'panel', id: panel.id });
        event.dataTransfer.setData(CHAT_PANEL_DND_TYPE, panel.id);
        event.dataTransfer.effectAllowed = 'move';
        const preview = document.createElement('div');
        preview.className = styles.dragPreview;
        preview.textContent = title;
        document.body.append(preview);
        dragPreview.current?.remove();
        dragPreview.current = preview;
        event.dataTransfer.setDragImage(preview, 18, 18);
    };
    const endPanelDrag = () => {
        dragPreview.current?.remove();
        dragPreview.current = null;
        endChatDrag();
    };

    useEffect(() => {
        let closed = false;
        void (async () => {
            await store.getState().open(panel.id, panel.cwd);
            if (!closed) await store.getState().loadModels();
        })();
        return () => {
            closed = true;
            dragPreview.current?.remove();
            void store.getState().open(null);
        };
    }, [panel.id, panel.cwd, store]);

    return <ChatStoreContext.Provider value={store}>
        <section className={styles.panel} data-chat-panel={panel.id}
            data-dragging={dragging || undefined}
            data-drop-before={dropSide === 'before' || undefined}
            data-drop-after={dropSide === 'after' || undefined}
            data-drop-direction={dropDirection}
            data-drop-swap={dropPlacement === 'swap' || undefined}>
            <header className={styles.header} draggable onDragStart={startPanelDrag} onDragEnd={endPanelDrag}>
                <strong className={styles.dragTitle} title={`${title}. Перетащите за верхнюю грань, чтобы переместить`}>
                    <ChatTitle title={title} />
                </strong>
                <button type="button" className={styles.close} aria-label={`Закрыть чат: ${title}`} title="Убрать из рабочей области"
                    onClick={() => removePanel(panel.id)}><IconClose size={16} /></button>
            </header>
            <div className={styles.body}>
                <Chat sendOrigin={sendOrigin} compact />
                <PromptInput sendOrigin={sendOrigin} inputId={`prompt-${panel.id}`} multiChat />
            </div>
        </section>
    </ChatStoreContext.Provider>;
}

export function ChatWorkspace() {
    const panels = useChatLayoutStore(state => state.panels);
    const direction = useChatLayoutStore(state => state.direction);
    const savedSizes = useChatLayoutStore(state => state.sizes);
    const setDirection = useChatLayoutStore(state => state.setDirection);
    const setPanelSizes = useChatLayoutStore(state => state.setPanelSizes);
    const clearPanels = useChatLayoutStore(state => state.clearPanels);
    const addPanel = useChatLayoutStore(state => state.addPanel);
    const movePanel = useChatLayoutStore(state => state.movePanel);
    const swapPanels = useChatLayoutStore(state => state.swapPanels);
    const activeDrag = useChatDragStore(state => state.active);
    const isSidebarVisible = useUIStore(state => state.isSidebarVisible);
    const toggleSidebar = useUIStore(state => state.toggleSidebar);
    const [dropPreview, setDropPreview] = useState<DropPreview | null>(null);
    const grid = useRef<HTMLDivElement>(null);
    const resizeCleanup = useRef<(() => void) | null>(null);

    const rawSizes = panels.map(panel => savedSizes[panel.id] ?? 1);
    const totalSize = rawSizes.reduce((sum, size) => sum + size, 0) || 1;
    const sizes = rawSizes.map(size => size / totalSize * 100);
    const squareGrid = panels.length === 4;

    useEffect(() => {
        if (!activeDrag) setDropPreview(null);
        if (activeDrag?.kind === 'panel' && !panels.some(panel => panel.id === activeDrag.id)) {
            setDropPreview(null);
            endChatDrag();
        }
    }, [activeDrag, panels]);

    useEffect(() => () => resizeCleanup.current?.(), []);

    const placePanel = (id: string, position: DropPreview) => {
        if (position.targetId === id) return;
        if (!squareGrid && position.direction !== direction) setDirection(position.direction);
        if (!position.targetId || position.side === 'append') {
            movePanel(id, null);
            return;
        }
        const exists = panels.some(panel => panel.id === id);
        if (position.placement === 'swap' && exists) {
            swapPanels(id, position.targetId);
            return;
        }
        if (position.side === 'before') {
            movePanel(id, position.targetId);
            return;
        }
        const targetIndex = panels.findIndex(panel => panel.id === position.targetId);
        movePanel(id, panels[targetIndex + 1]?.id ?? null);
    };

    const dragKind = (event: DragEvent): DropPreview['kind'] | null => {
        if (event.dataTransfer?.types.includes(CHAT_DND_TYPE)) return 'chat';
        if (event.dataTransfer?.types.includes(CHAT_PANEL_DND_TYPE)) return 'panel';
        return activeDrag?.kind ?? null;
    };

    const updateDropPreview = (event: DragEvent) => {
        const kind = dragKind(event);
        if (!kind) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = kind === 'panel' ? 'move' : 'copy';
        const next = previewFor(event, kind, direction);
        setDropPreview(previous => samePreview(previous, next) ? previous : next);
    };

    const leaveDropPreview = (event: DragEvent) => {
        const related = event.relatedTarget;
        const current = event.currentTarget as HTMLElement | null;
        if (!related || !(related instanceof Node) || !current?.contains(related)) setDropPreview(null);
    };

    const dropItem = (event: DragEvent) => {
        const kind = dragKind(event);
        if (!kind) return;
        event.preventDefault();
        const position = previewFor(event, kind, direction);
        try {
            if (kind === 'panel') {
                const id = readChatPanelDrag(event.dataTransfer);
                if (id) placePanel(id, position);
                return;
            }
            const panel = readChatDrag(event.dataTransfer);
            if (!panel) return;
            if (!panels.some(item => item.id === panel.id) && !addPanel(panel)) return;
            placePanel(panel.id, position);
        } finally {
            setDropPreview(null);
            endChatDrag();
        }
    };

    const startResize = (event: PointerEvent, index: number) => {
        if (event.button !== 0 || !grid.current || index >= sizes.length - 1) return;
        event.preventDefault();
        event.stopPropagation();
        resizeCleanup.current?.();
        const rect = grid.current.getBoundingClientRect();
        const start = direction === 'vertical' ? event.clientX : event.clientY;
        const total = direction === 'vertical' ? rect.width : rect.height;
        const startSizes = sizes.slice();
        const pairTotal = startSizes[index] + startSizes[index + 1];
        const minimum = Math.min(18, pairTotal / 2 - 1);
        let latest = startSizes;
        const update = (moveEvent: PointerEvent) => {
            const coordinate = direction === 'vertical' ? moveEvent.clientX : moveEvent.clientY;
            const delta = total ? (coordinate - start) / total * 100 : 0;
            const first = Math.max(minimum, Math.min(startSizes[index] + delta, pairTotal - minimum));
            const next = startSizes.slice();
            next[index] = first;
            next[index + 1] = pairTotal - first;
            latest = next;
            setPanelSizes(Object.fromEntries(panels.map((panel, i) => [panel.id, next[i]])), false);
        };
        const finish = (cancel = false) => {
            if (cancel) latest = startSizes;
            setPanelSizes(Object.fromEntries(panels.map((panel, i) => [panel.id, latest[i]])), true);
            resizeCleanup.current?.();
        };
        const stop = () => finish();
        const cancel = (keyboardEvent: KeyboardEvent) => {
            if (keyboardEvent.key !== 'Escape') return;
            keyboardEvent.preventDefault();
            finish(true);
        };
        resizeCleanup.current = () => {
            window.removeEventListener('pointermove', update);
            window.removeEventListener('pointerup', stop);
            window.removeEventListener('pointercancel', stop);
            window.removeEventListener('keydown', cancel);
            document.body.classList.remove('workspaceResizing');
            resizeCleanup.current = null;
        };
        document.body.classList.add('workspaceResizing');
        window.addEventListener('pointermove', update);
        window.addEventListener('pointerup', stop);
        window.addEventListener('pointercancel', stop);
        window.addEventListener('keydown', cancel);
    };

    const adjustResize = (index: number, event: KeyboardEvent) => {
        const positive = direction === 'vertical' ? event.key === 'ArrowRight' : event.key === 'ArrowDown';
        const negative = direction === 'vertical' ? event.key === 'ArrowLeft' : event.key === 'ArrowUp';
        if ((!positive && !negative) || index >= sizes.length - 1) return;
        event.preventDefault();
        const pairTotal = sizes[index] + sizes[index + 1];
        const minimum = Math.min(18, pairTotal / 2 - 1);
        const first = Math.max(minimum, Math.min(sizes[index] + (positive ? 3 : -3), pairTotal - minimum));
        const next = sizes.slice();
        next[index] = first;
        next[index + 1] = pairTotal - first;
        setPanelSizes(Object.fromEntries(panels.map((panel, i) => [panel.id, next[i]])), true);
    };

    return <section className={styles.workspace} data-sidebar-hidden={!isSidebarVisible || undefined}
        aria-label="Рабочая область чатов">
        {!isSidebarVisible && <button type="button" className={styles.sidebarButton}
            onClick={toggleSidebar} aria-label="Показать боковую панель" title="Показать боковую панель">
            <IconPanelRight />
        </button>}
        <div ref={grid} className={`${styles.grid} ${direction === 'horizontal' ? styles.horizontal : styles.vertical}`}
            data-layout-direction={squareGrid ? 'grid' : direction}
            data-layout-grid={squareGrid || undefined}
            style={{
                '--workspace-columns': String(Math.max(1, panels.length)),
                gridTemplateColumns: !squareGrid && direction === 'vertical' ? sizes.map(size => `${size}fr`).join(' ') : undefined,
                gridTemplateRows: !squareGrid && direction === 'horizontal' ? sizes.map(size => `${size}fr`).join(' ') : undefined,
            }}
            onDragEnter={updateDropPreview}
            onDragOver={updateDropPreview}
            onDragLeave={leaveDropPreview}
            onDrop={dropItem}>
            {dropPreview && !dropPreview.targetId && <div className={styles.appendPreview} aria-hidden="true">
                <span>Добавить сюда</span>
            </div>}
            {panels.map((panel, index) => <div key={panel.id} className={styles.cell}>
                <ChatPanelView panel={panel}
                    dropSide={dropPreview?.targetId === panel.id && dropPreview.side !== 'append' ? dropPreview.side : undefined}
                    dropDirection={dropPreview?.targetId === panel.id ? dropPreview.direction : undefined}
                    dropPlacement={dropPreview?.targetId === panel.id ? dropPreview.placement : undefined} />
                {!squareGrid && index < panels.length - 1 && <button type="button" className={styles.resizeHandle}
                    aria-label={`Изменить размер между чатами ${index + 1} и ${index + 2}`}
                    aria-orientation={direction === 'vertical' ? 'vertical' : 'horizontal'}
                    aria-valuemin={18} aria-valuemax={82} aria-valuenow={Math.round(sizes[index])}
                    onPointerDown={event => startResize(event, index)}
                    onKeyDown={event => adjustResize(index, event)} />}
            </div>)}
        </div>
    </section>;
}
