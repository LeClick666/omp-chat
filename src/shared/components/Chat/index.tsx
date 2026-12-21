import type { RefObject } from 'preact';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { memo } from 'preact/compat';
import { useChatPanelStore } from '@/shared/store/chatContext';
import { useAskStore } from '@/shared/store/ask.store';
import type { ChatMessage, Entry, ToolStep, WorkStep } from '@/shared/store/streaming.store';
import { Skeleton } from '@/shared/components/Skeleton';
import { Activity, replyActivity } from './_/components/Activity';
import { Message } from './_/components/Message';
import { MessageRail } from './_/components/MessageRail';
import { ReasoningBlock } from './_/components/Message/_/components/ReasoningBlock';
import { ScrollDown } from './_/components/ScrollDown';
import styles from './Chat.module.scss';

type BubbleRef = RefObject<HTMLDivElement>;

const History = memo(function History({ messages, count, submitted, lastBubble, scope }: {
    messages: Entry[]; count: number; submitted: ChatMessage | null; lastBubble: BubbleRef; scope: string;
}) {
    // Preserve the animated DOM node when OMP gives the local echo its permanent id.
    const lastUser = submitted ? count : messages.findLastIndex(item => item.role === 'user');
    const rows = messages.map((item, index) => {
        if (index >= count) return null;
        if (item.role === 'work') return <ReasoningBlock key={item.id} id={`${scope}:history:${item.id}`} steps={item.steps} />;
        return <Message key={item.role === 'user' ? `user-${index}` : item.id} message={item}
            bubbleRef={index === lastUser ? lastBubble : undefined} />;
    });
    if (submitted) rows.push(<Message key={`user-${count}`} message={submitted} bubbleRef={lastBubble} />);
    return <>{rows}</>;
});

// Draft arguments, live events and history refer to the same call by id.
function liveSteps(saved: WorkStep[] | undefined, draft: WorkStep[] | undefined, tools: ToolStep[]) {
    if (!draft?.length && !tools.length) return saved;
    const steps = saved ? saved.slice() : [];
    function merge(step: WorkStep) {
        if (step.kind === 'summary') {
            steps.push(step);
            return;
        }
        const i = steps.findLastIndex(s => s.kind === 'tool' && s.toolCallId === step.toolCallId);
        const previous = steps[i];
        if (previous?.kind !== 'tool') steps.push(step);
        else if (step.status !== 'draft' && !previous.result) {
            steps[i] = { ...step, args: step.args ?? previous.args };
        }
    }
    // A previous call may still be waiting for its history entry. Place the
    // draft after those calls, but before its own executions replace its args.
    for (const tool of tools) {
        if (draft?.some(step => step.kind === 'tool' && step.toolCallId === tool.toolCallId)) {
            draft.forEach(merge);
            draft = undefined;
        }
        merge(tool);
    }
    draft?.forEach(merge);
    return steps;
}

function animateSend(bubble: HTMLDivElement, origin: DOMRect, viewport: DOMRect) {
    const target = bubble.getBoundingClientRect();
    // Keep the launch point inside the transcript's scroll clip.
    const x = Math.min(origin.right - 20, target.right + 52) - target.right;
    const y = Math.min(origin.bottom - 12, viewport.bottom - 8) - target.bottom;
    const scale = Math.min(.55, 48 / Math.max(target.width, target.height));
    bubble.animate([
        { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: .14, easing: 'cubic-bezier(.22,.72,.28,1)' },
        { transform: 'translateY(-2px) scale(1.012)', opacity: 1, offset: .74, easing: 'ease-out' },
        { transform: 'none', opacity: 1 },
    ], { duration: 420 });
}
function animateQueued(bubble: HTMLDivElement) {
    bubble.animate([
        { transform: 'translateY(10px) scale(.985)', opacity: .2 },
        { transform: 'translateY(-2px) scale(1.01)', opacity: 1, offset: .72, easing: 'ease-out' },
        { transform: 'none', opacity: 1 },
    ], { duration: 280, easing: 'ease-out' });
}

const HistorySkeleton = memo(function HistorySkeleton() {
    return <div className={styles.historySkeleton} role="status" aria-label="Загрузка истории чата">
        <div className={styles.bubble}><Skeleton /></div>
        <div className={styles.lines}>
            <Skeleton width="84%" /><Skeleton width="96%" /><Skeleton width="65%" />
        </div>
        <div className={styles.bubble}><Skeleton /><Skeleton width="57%" /></div>
        <div className={styles.lines}>
            <Skeleton width="95%" /><Skeleton width="78%" /><Skeleton width="90%" /><Skeleton width="43%" />
        </div>
    </div>;
});

export function Chat({ sendOrigin, compact = false }: { sendOrigin: RefObject<DOMRect>; compact?: boolean }) {
    const messages = useChatPanelStore(s => s.messages);
    const submitted = useChatPanelStore(s => s.submitted);
    const partial = useChatPanelStore(s => s.partial);
    const running = useChatPanelStore(s => s.running);
    const session = useChatPanelStore(s => s.chatId);
    const workScope = session ?? 'new';
    const waiting = useAskStore(s => !!session && s.has(session));
    const compacting = useChatPanelStore(s => s.manualCompact || s.compacting);
    const activeTools = useChatPanelStore(s => s.activeTools);
    const loading = useChatPanelStore(s => s.loading);
    const historyComplete = useChatPanelStore(s => s.historyComplete);
    const container = useRef<HTMLDivElement>(null);
    const content = useRef<HTMLDivElement>(null);
    const scrollFrame = useRef(0);
    const autoScrolling = useRef(false);
    const autoScrollUntil = useRef(0);
    const lastBubble = useRef<HTMLDivElement>(null);
    const follow = useRef(true);
    const onJump = useCallback((atBottom: boolean) => {
        autoScrolling.current = false;
        follow.current = atBottom;
    }, []);
    const scrollToBottom = useCallback(() => {
        const el = container.current;
        if (!el || !follow.current) return;
        autoScrolling.current = true;
        autoScrollUntil.current = Date.now() + 150;
        el.scrollTop = el.scrollHeight;
    }, []);
    const scheduleScrollToBottom = useCallback(() => {
        if (scrollFrame.current) return;
        scrollFrame.current = requestAnimationFrame(() => {
            scrollFrame.current = 0;
            scrollToBottom();
        });
    }, [scrollToBottom]);
    const last = messages.at(-1);
    const tail = running && !submitted && last?.role === 'work' ? last : null;
    const steps = useMemo(() => liveSteps(tail?.steps, partial?.steps, activeTools), [tail, partial?.steps, activeTools]);
    const onWheel = useCallback((event: WheelEvent) => {
        const el = container.current;
        if (!el || !event.deltaY) return;
        autoScrolling.current = false;
        autoScrollUntil.current = 0;

        let node = event.target instanceof Element ? event.target : null;
        let marked = false;
        let block: HTMLElement | null = null;
        while (node && node !== el) {
            if (node instanceof HTMLElement && node.matches('[data-scroll-block]')) {
                marked = true;
                if (node.scrollHeight > node.clientHeight) {
                    block = node;
                    break;
                }
            }
            node = node.parentElement;
        }
        if (!marked) return;
        if (event.deltaY < 0) follow.current = false;
        if (!block) return;

        const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * el.clientHeight : event.deltaY;
        const atTop = block.scrollTop <= 0;
        const atBottom = block.scrollHeight - block.scrollTop - block.clientHeight <= 1;
        if ((delta < 0 && atTop) || (delta > 0 && atBottom)) {
            event.preventDefault();
            el.scrollTop = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, el.scrollTop + delta));
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }
    }, []);

    useLayoutEffect(() => {
        const el = container.current!;
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, [onWheel]);

    useLayoutEffect(() => {
        const resize = new ResizeObserver(() => {
            if (historyComplete) scheduleScrollToBottom();
        });
        resize.observe(content.current!);
        resize.observe(container.current!);
        if (!loading) {
            scrollToBottom();
            scheduleScrollToBottom();
        }
        return () => {
            resize.disconnect();
            if (scrollFrame.current) {
                cancelAnimationFrame(scrollFrame.current);
                scrollFrame.current = 0;
            }
        };
    }, [historyComplete, loading, scheduleScrollToBottom, scrollToBottom]);
    useLayoutEffect(() => {
        if (submitted || last?.role === 'user') {
            follow.current = true;
            const el = container.current!;
            el.scrollTop = el.scrollHeight;
            scheduleScrollToBottom();
            // Consume the launch only once, whether the local echo or SSE arrived first.
            if (lastBubble.current) {
                const origin = sendOrigin.current;
                if (origin) animateSend(lastBubble.current, origin, el.getBoundingClientRect());
                else if (submitted && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) animateQueued(lastBubble.current);
                sendOrigin.current = null;
            }
        }
    }, [last, submitted, sendOrigin, scheduleScrollToBottom]);

    return (
        <>
            <div ref={container} className={`${styles.chat} ${compact ? styles.compact : ''}`} aria-busy={loading}
                onScroll={({ currentTarget: el }) => {
                    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                    if (autoScrolling.current && Date.now() < autoScrollUntil.current) {
                        if (nearBottom) {
                            follow.current = true;
                            autoScrolling.current = false;
                        }
                        return;
                    }
                    autoScrolling.current = false;
                    follow.current = nearBottom;
                }}>
                <div ref={content} className={styles.content}>
                    {loading ? <HistorySkeleton /> : <>
                        <History messages={messages} count={messages.length - (tail ? 1 : 0)}
                            submitted={submitted} lastBubble={lastBubble} scope={workScope} />
                        {running && !!steps?.length && <ReasoningBlock key="live" id={`${workScope}:live`}
                            steps={steps} liveFrom={tail?.steps.length ?? 0} />}
                        {partial?.message && <Message message={partial.message} streaming />}
                        {(running || compacting) && <Activity kind={
                            waiting ? 'waiting' : compacting ? 'compacting' : replyActivity(activeTools, partial)
                        } />}
                    </>}
                </div>
            </div>
            {!loading && <MessageRail container={container} messages={messages} submitted={submitted} onJump={onJump} />}
            {!!messages.length && <ScrollDown chatContainerRef={container} messages={messages} />}
        </>
    );
}
