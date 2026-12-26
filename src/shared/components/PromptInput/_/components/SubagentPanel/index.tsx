import { memo } from 'preact/compat';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { toolActivityLabel } from '@/shared/components/Chat/_/components/Activity';
import { Unfold } from '@/shared/components/Chat/_/components/Unfold';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { IconClose } from '@/shared/icons/IconClose';
import { useChatPanelStore } from '@/shared/store/chatContext';
import type { LiveSubagent } from '@/shared/store/subagents';
import styles from './SubagentPanel.module.scss';

const phases = {
    started: 'Запускается', pending: 'В очереди', running: 'Работает', retry: 'Повторяет запрос',
    thinking: 'Думает', text: 'Пишет ответ', call: 'Готовит вызов',
};

function activity({ phase, tool }: LiveSubagent) {
    if (!tool || phase === 'retry') return phases[phase];
    if (tool === 'wait' || tool === 'vibe_wait') return 'Ожидает';
    return toolActivityLabel(tool, phase === 'call');
}

function elapsed(seconds: number) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

type AgentSelection = { id: string; anchor: HTMLButtonElement };

function Panel({ active }: { active: LiveSubagent[] }) {
    const [expanded, setExpanded] = useState(false);
    const [selected, setSelected] = useState<AgentSelection | null>(null);
    const header = useRef<HTMLButtonElement>(null);
    const popup = useRef<HTMLDivElement>(null);
    const listId = `subagent-list-${useId()}`;
    const popupId = `subagent-details-${useId()}`;
    // Keep the last frame intact until the outer fold finishes closing.
    const last = useRef(active);
    useLayoutEffect(() => {
        if (active.length) last.current = active;
    }, [active]);
    const agents = active.length ? active : last.current;
    const count = agents.length;
    const selectedAgent = selected && agents.find(agent => agent.id === selected.id);
    const selectAgent = (agent: LiveSubagent, anchor: HTMLButtonElement) => {
        setSelected({ id: agent.id, anchor });
    };

    useLayoutEffect(() => {
        if (selected && !agents.some(agent => agent.id === selected.id)) {
            popup.current?.hidePopover();
            setSelected(null);
        }
    }, [agents, selected]);

    useLayoutEffect(() => {
        const panel = popup.current;
        const selection = selected;
        if (!panel || !selection || !selectedAgent || !selection.anchor.isConnected) {
            if (panel?.matches(':popover-open')) panel.hidePopover();
            return;
        }
        if (!panel.matches(':popover-open')) panel.showPopover();

        const viewport = window.visualViewport;
        const position = () => {
            const rect = selection.anchor.getBoundingClientRect();
            const top = viewport?.offsetTop ?? 0;
            const left = viewport?.offsetLeft ?? 0;
            const height = viewport?.height ?? innerHeight;
            const width = viewport?.width ?? innerWidth;
            const above = rect.top - panel.offsetHeight - 8;
            const bottom = top + height;
            const flip = rect.bottom + panel.offsetHeight + 8 > bottom - 12 && above >= top + 12;
            const y = flip ? above : rect.bottom + 8;
            panel.toggleAttribute('data-above', flip);
            panel.style.top = `${Math.max(top + 12, Math.min(y, bottom - panel.offsetHeight - 12))}px`;
            panel.style.left = `${Math.max(left + 12, Math.min(rect.left, left + width - panel.offsetWidth - 12))}px`;
        };
        position();
        const resize = new ResizeObserver(position);
        resize.observe(panel);
        const visibility = new IntersectionObserver(([entry]) => {
            if (!entry.isIntersecting) panel.hidePopover();
        });
        visibility.observe(selection.anchor);
        window.addEventListener('scroll', position, true);
        window.addEventListener('resize', position);
        viewport?.addEventListener('resize', position);
        viewport?.addEventListener('scroll', position);
        return () => {
            resize.disconnect();
            visibility.disconnect();
            window.removeEventListener('scroll', position, true);
            window.removeEventListener('resize', position);
            viewport?.removeEventListener('resize', position);
            viewport?.removeEventListener('scroll', position);
        };
    }, [selected, selectedAgent?.id]);

    return <section className={styles.panel} aria-label="Субагенты" onKeyDown={event => {
        if (event.key !== 'Escape') return;
        if (popup.current?.matches(':popover-open')) {
            event.stopPropagation();
            popup.current.hidePopover();
            return;
        }
        if (!expanded) return;
        event.stopPropagation();
        setExpanded(false);
        header.current?.focus({ preventScroll: true });
    }}>
        <div className={styles.header}>
            <button ref={header} type="button" className={styles.toggle} aria-expanded={expanded}
                aria-controls={expanded ? listId : undefined}
                onClick={() => {
                    popup.current?.hidePopover();
                    setSelected(null);
                    setExpanded(open => !open);
                }}>
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                    <path d="M12 8v3m-7 5v-2a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v2" />
                    <circle cx="12" cy="5" r="3" /><circle cx="5" cy="19" r="3" /><circle cx="19" cy="19" r="3" />
                </svg>
                <span className={styles.title} aria-live="polite" aria-atomic="true">Субагенты <b>{count}</b></span>
                <IconChevronDown />
            </button>
            <div className={styles.preview} aria-label="Активные сабагенты" aria-hidden={expanded}>
                {agents.slice(0, 2).map(agent => <button key={agent.id} type="button" className={styles.summary}
                    tabIndex={expanded ? -1 : 0} aria-haspopup="dialog" aria-controls={popupId}
                    aria-expanded={selected?.id === agent.id}
                    onClick={event => selectAgent(agent, event.currentTarget)}>
                    <i className={styles.spinner} aria-hidden="true" />
                    <strong>{agent.id.replace(/^\d+-/, '')}</strong>
                    <span>{activity(agent)}</span>
                </button>)}
                {count > 2 && <span>+{count - 2}</span>}
            </div>
        </div>
        <Unfold open={expanded}>{() => <AgentList agents={agents} id={listId} popupId={popupId}
            selectedId={selected?.id} onSelect={selectAgent} />}</Unfold>
        <div ref={popup} id={popupId} role="dialog" aria-label="Информация о сабагенте" className={styles.popup}
            popover="auto" data-swipe-ignore="true"
            onToggle={event => {
                if (!event.currentTarget.matches(':popover-open')) setSelected(null);
            }}>
            {selectedAgent && <>
                <header className={styles.popupHeader}>
                    <div className={styles.popupIdentity}>
                        <strong title={selectedAgent.id}>{selectedAgent.id.replace(/^\d+-/, '')}</strong>
                        {selectedAgent.agent && <small>{selectedAgent.agent}</small>}
                    </div>
                    <button type="button" className={styles.popupClose} aria-label="Закрыть"
                        onClick={() => popup.current?.hidePopover()}>
                        <IconClose size={16} fill="currentColor" />
                    </button>
                </header>
                {(selectedAgent.intent || selectedAgent.description) &&
                    <p className={styles.popupDetail}>{selectedAgent.intent || selectedAgent.description}</p>}
                <dl className={styles.metrics}>
                    <div><dt>Состояние</dt><dd>{activity(selectedAgent)}</dd></div>
                    {selectedAgent.tool && <div><dt>Инструмент</dt><dd>{selectedAgent.tool}</dd></div>}
                    {selectedAgent.model && <div><dt>Модель</dt><dd title={selectedAgent.model}>{selectedAgent.model.split('/').at(-1)}</dd></div>}
                    {selectedAgent.seconds != null && <div><dt>Время</dt><dd>{elapsed(selectedAgent.seconds)}</dd></div>}
                </dl>
                {selectedAgent.percent != null && <div className={styles.progress}
                    aria-label={`Прогресс ${selectedAgent.percent}%`}>
                    <span style={{ width: `${Math.max(0, Math.min(100, selectedAgent.percent))}%` }} />
                </div>}
            </>}
        </div>
    </section>;
}

function AgentList({ agents, id, popupId, selectedId, onSelect }: {
    agents: LiveSubagent[];
    id: string;
    popupId: string;
    selectedId?: string;
    onSelect: (agent: LiveSubagent, anchor: HTMLButtonElement) => void;
}) {
    const list = useRef<HTMLUListElement>(null);
    useLayoutEffect(() => {
        // The fold handles toggles; animate roster changes independently, measuring
        // the intrinsic, scroll-capped list rather than its transitioning viewport.
        const content = list.current!;
        const viewport = content.parentElement!;
        const observer = new ResizeObserver(([entry]) => {
            viewport.style.setProperty('--list-height', `${entry.borderBoxSize[0].blockSize}px`);
        });
        observer.observe(content, { box: 'border-box' });
        return () => observer.disconnect();
    }, []);
    return <div className={styles.viewport}>
        <ul ref={list} id={id} className={styles.list} tabIndex={0}>
            {agents.map(agent => {
                const detail = agent.intent || agent.description;
                return <li key={agent.id}>
                    <button type="button" className={styles.agent} aria-haspopup="dialog" aria-controls={popupId}
                        aria-expanded={selectedId === agent.id} onClick={event => onSelect(agent, event.currentTarget)}>
                        <i className={styles.spinner} aria-hidden="true" />
                        <div className={styles.info}>
                            <div className={styles.identity}>
                                <strong title={agent.id}>{agent.id}</strong>
                                {agent.agent && <small>{agent.agent}</small>}
                                {agent.model && <span title={agent.model}>{agent.model.split('/').at(-1)}</span>}
                            </div>
                            {detail && <span title={detail}>{detail}</span>}
                        </div>
                        <div className={styles.status}>
                            <span title={agent.tool}>{activity(agent)}</span>
                            <small>
                                {agent.percent != null && <span>{agent.percent}%</span>}
                                {agent.seconds != null && <span>{elapsed(agent.seconds)}</span>}
                            </small>
                        </div>
                    </button>
                </li>;
            })}
        </ul>
    </div>;
}

export const SubagentPanel = memo(function SubagentPanel() {
    const agents = useChatPanelStore(s => s.subagents);
    const visible = agents.length > 0;
    return <div className={styles.slot} data-open={visible}>
        <Unfold open={visible}>{() => <Panel active={agents} />}</Unfold>
    </div>;
});
