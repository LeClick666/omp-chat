import type { RefObject } from 'preact';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { memo } from 'preact/compat';
import { useChatStore } from '@/shared/store/chat.store';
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

export function Chat({ sendOrigin }: { sendOrigin: RefObject<DOMRect> }) {
    const messages = useChatStore(s => s.messages);
    const submitted = useChatStore(s => s.submitted);
    const partial = useChatStore(s => s.partial);
    const running = useChatStore(s => s.running);
    const session = useChatStore(s => s.chatId);
    const workScope = session ?? 'new';
    const waiting = useAskStore(s => !!session && s.has(session));
    const compacting = useChatStore(s => s.manualCompact || s.compacting);
    const activeTools = useChatStore(s => s.activeTools);
    const loading = useChatStore(s => s.loading);
    const container = useRef<HTMLDivElement>(null);
    const content = useRef<HTMLDivElement>(null);
    const lastBubble = useRef<HTMLDivElement>(null);
    const follow = useRef(true);
    const onJump = useCallback((atBottom: boolean) => { follow.current = atBottom; }, []);
    const last = messages.at(-1);
    const tail = running && !submitted && last?.role === 'work' ? last : null;
    const steps = useMemo(() => liveSteps(tail?.steps, partial?.steps, activeTools), [tail, partial?.steps, activeTools]);

    useLayoutEffect(() => {
        const el = container.current!;
        const resize = new ResizeObserver(() => {
            if (follow.current) el.scrollTop = el.scrollHeight;
        });
        resize.observe(content.current!);
        resize.observe(el);
        return () => resize.disconnect();
    }, []);
    useLayoutEffect(() => {
        if (submitted || last?.role === 'user') {
            follow.current = true;
            const el = container.current!;
            el.scrollTop = el.scrollHeight;
            // Consume the launch only once, whether the local echo or SSE arrived first.
            if (sendOrigin.current && lastBubble.current) {
                animateSend(lastBubble.current, sendOrigin.current, el.getBoundingClientRect());
                sendOrigin.current = null;
            }
        }
    }, [last, submitted, sendOrigin]);

    return (
        <>
            <div ref={container} className={styles.chat} aria-busy={loading}
                onScroll={({ currentTarget: el }) => { follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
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
            {!loading && <MessageRail container={container} messages={messages} submitted={submitted}
                livePreview={partial?.message?.message.slice(0, 120)} onJump={onJump} />}
            {!!messages.length && <ScrollDown chatContainerRef={container} messages={messages} />}
        </>
    );
}
