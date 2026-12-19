import { memo } from 'preact/compat';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { toolActivityLabel } from '@/shared/components/Chat/_/components/Activity';
import { Unfold } from '@/shared/components/Chat/_/components/Unfold';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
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

function Panel({ active }: { active: LiveSubagent[] }) {
    const [expanded, setExpanded] = useState(false);
    const header = useRef<HTMLButtonElement>(null);
    // Keep the last frame intact until the outer fold finishes closing.
    const last = useRef(active);
    useLayoutEffect(() => {
        if (active.length) last.current = active;
    }, [active]);
    const agents = active.length ? active : last.current;
    const count = agents.length;
    return <section className={styles.panel} aria-label="Субагенты" onKeyDown={event => {
        if (event.key !== 'Escape' || !expanded) return;
        event.stopPropagation();
        setExpanded(false);
        header.current?.focus({ preventScroll: true });
    }}>
        <button ref={header} type="button" className={styles.header} aria-expanded={expanded}
            aria-controls={expanded ? 'subagent-list' : undefined}
            onClick={() => setExpanded(open => !open)}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                <path d="M12 8v3m-7 5v-2a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v2" />
                <circle cx="12" cy="5" r="3" /><circle cx="5" cy="19" r="3" /><circle cx="19" cy="19" r="3" />
            </svg>
            <span className={styles.title} aria-live="polite" aria-atomic="true">Субагенты <b>{count}</b></span>
            <span className={styles.preview} aria-hidden={expanded}>
                {agents.slice(0, 2).map(agent => <span key={agent.id} className={styles.summary}>
                    <i className={styles.spinner} aria-hidden="true" />
                    <strong>{agent.id.replace(/^\d+-/, '')}</strong>
                    <span>{activity(agent)}</span>
                </span>)}
                {count > 2 && <span>+{count - 2}</span>}
            </span>
            <IconChevronDown />
        </button>
        <Unfold open={expanded}>{() => <AgentList agents={agents} />}</Unfold>
    </section>;
}

function AgentList({ agents }: { agents: LiveSubagent[] }) {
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
        <ul ref={list} id="subagent-list" className={styles.list} tabIndex={0}>
            {agents.map(agent => {
                const detail = agent.intent || agent.description;
                return <li key={agent.id}>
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
                            {!!agent.seconds && <span>{elapsed(agent.seconds)}</span>}
                        </small>
                    </div>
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
