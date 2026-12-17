import { memo } from 'preact/compat';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { IconSuccess } from '@/shared/icons/IconSuccess';
import type { TodoPhase } from '@/shared/services/omp';
import { useUIStore } from '@/shared/store/ui.store';
import styles from './TaskBoard.module.scss';

const labels = {
    pending: 'В очереди', in_progress: 'В работе', completed: 'Готово',
    cancelled: 'Отменено', abandoned: 'Отменено', blocked: 'Заблокировано',
};

export const TaskBoard = memo(function TaskBoard({ phases, running }: { phases: TodoPhase[]; running: boolean }) {
    const [expanded, setExpanded] = useState<boolean>();
    const mobile = useUIStore(s => s.isMobile);
    const body = useRef<HTMLDivElement>(null);
    const id = useId();
    const open = expanded ?? (running && !mobile);
    let total = 0;
    let completed = 0;
    let current = -1;
    for (const phase of phases) {
        for (const task of phase.tasks) {
            if (task.status === 'completed') completed++;
            if (task.status === 'in_progress') current = total;
            total++;
        }
    }

    useLayoutEffect(() => {
        const box = body.current;
        const row = box?.querySelector<HTMLElement>('[aria-current="step"]');
        if (!box || !row) return;
        const offset = row.offsetTop - box.scrollTop;
        if (offset < 0 || offset + row.clientHeight > box.clientHeight) {
            box.scrollTop += offset - (box.clientHeight - row.clientHeight) / 2;
        }
    }, [open, current]);

    if (!total) return null;
    return (
        <section className={styles.board} aria-label="План работы" data-live={running || undefined} data-tasks-open={open || undefined}
            onKeyDown={event => { if (event.key === 'Escape') setExpanded(false); }}>
            <button type="button" className={styles.heading} aria-expanded={open} aria-controls={open ? id : undefined}
                aria-label={`Задачи: выполнено ${completed} из ${total}`} onClick={() => setExpanded(!open)}>
                <span>Задачи</span>
                <span className={styles.counter} aria-live="polite">{completed}/{total}</span>
                <IconChevronDown />
            </button>
            {open && <div id={id} className={styles.panel} data-swipe-ignore="true">
                <header><strong>Задачи</strong><span>{completed} из {total}</span></header>
                <progress value={completed} max={total} aria-label="Выполнено задач" />
                <div className={styles.body} ref={body} tabIndex={0}>
                    {phases.map((phase, index) => <div key={index}>
                        {phase.name && phase.name !== 'Tasks' && <h3>{phase.name}</h3>}
                        <ol>
                            {phase.tasks.map(({ status, content }, i) => <li key={i} className={styles[status]}
                                aria-current={status === 'in_progress' ? 'step' : undefined}
                                style={{ '--task-index': Math.min(i, 5) }}>
                                <span className={styles.mark} role="img" aria-label={labels[status]} title={labels[status]}>
                                    {status === 'completed' && <IconSuccess />}
                                </span>
                                <span>{content}</span>
                            </li>)}
                        </ol>
                    </div>)}
                </div>
            </div>}
        </section>
    );
});
