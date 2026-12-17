import { memo } from 'preact/compat';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { IconBrain } from '@/shared/icons/IconBrain';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { useUIStore } from '@/shared/store/ui.store';
import type { WorkStep } from '@/shared/store/streaming.store';
import { showWorkStep } from '@/shared/store/taskPlan';
import { StepText } from '../../../../StepText';
import { ToolActivity } from '../../../../ToolActivity';
import { Unfold } from '../../../../Unfold';
import styles from './ReasoningBlock.module.scss';

const recentCount = 4;

export const ReasoningBlock = memo(function ReasoningBlock({ steps, liveFrom }: { steps: WorkStep[]; liveFrom?: number }) {
    const live = liveFrom !== undefined;
    const display = useUIStore(s => s.toolDisplay);
    const [expanded, setExpanded] = useState(live);
    const [showAll, setShowAll] = useState(!live);
    const visible = display === 'hidden' ? steps.filter(s => s.kind === 'summary')
        : steps.every(showWorkStep) ? steps : steps.filter(showWorkStep);
    // Reopening the disclosure or showing earlier steps isn't a new arrival.
    const seen = useRef(liveFrom ?? 0);
    const enterFrom = live ? seen.current : Infinity;
    useLayoutEffect(() => { seen.current = visible.length; }, [visible.length]);
    if (!visible.length) return null;
    let start = showAll ? 0 : Math.max(0, visible.length - recentCount);
    if (start) {
        const active = visible.findIndex(s => s.kind === 'tool' && (s.status === 'running' || s.status === 'draft'));
        if (active >= 0) start = Math.min(start, active);
    }
    const title = visible.some(s => s.kind === 'tool') ? 'Ход работы' : 'Пояснения';
    return (
        <section className={styles.reasoningSection} aria-label={title} data-live={live || undefined}>
            <button type="button" className={styles.reasoningToggle} onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
                <IconBrain color="currentColor" />{title}<span>{visible.length}</span><IconChevronDown />
            </button>
            <Unfold open={expanded}>{() => <div className={styles.reasoningItems}>
                {!!start && <button className={styles.more} onClick={() => setShowAll(true)}>Показать предыдущие шаги · {start}</button>}
                {(start ? visible.slice(start) : visible).map((step, index) => step.kind === 'tool' ? (
                    <ToolActivity key={`${step.toolCallId}:${display}`} tool={step} expanded={display === 'expanded'}
                        enter={start + index >= enterFrom} />
                ) : (
                    <div className={styles.reasoningItem} key={start + index}>
                        <div className={styles.description}>
                            <StepText text={step.text.replace(/\*\*([^*]+)\*\*/g, '$1')} enter={start + index >= enterFrom} />
                        </div>
                        {!!step.duration && <small>{Math.max(1, Math.round(step.duration / 1000))} с</small>}
                    </div>
                ))}
            </div>}</Unfold>
        </section>
    );
});
