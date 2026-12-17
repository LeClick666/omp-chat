import type { ComponentChild, RefObject } from 'preact';
import { lazy, memo, Suspense, useMemo } from 'preact/compat';
import { useUIStore } from '@/shared/store/ui.store';
import { LoadingImage, Skeleton } from '@/shared/components/Skeleton';
import type { ChatMessage } from '@/shared/store/streaming.store';
import { linksIn } from '@/shared/utils/links';
import { CopyButton } from './_/components/CopyButton';
import remarkGfm from 'remark-gfm';
import { useMathPlugins, convertLatexToMarkdownMath } from './_/hooks/useMathPlugins';
import { createMarkdownComponents } from './_/components/CreateMarkdownComponents';
import styles from './Message.module.scss';

const ReactMarkdown = lazy(() => import('react-markdown'));

function linkify(text: string) {
    let cursor = 0;
    let parts: ComponentChild[] | undefined;
    for (const link of linksIn(text)) {
        parts ??= [];
        if (link.index > cursor) parts.push(text.slice(cursor, link.index));
        parts.push(<a key={link.index} href={link.href} target="_blank" rel="noopener noreferrer">{link.text}</a>);
        cursor = link.index + link.text.length;
    }
    if (!parts) return text;
    if (cursor < text.length) parts.push(text.slice(cursor));
    return parts;
}

function PendingMarkdown({ length }: { length: number }) {
    return <div className={styles.pendingText} role="status" aria-label="Оформление ответа">
        {length > 90 && <Skeleton width="93%" />}
        {length > 180 && <Skeleton width="82%" />}
        <Skeleton width={length > 90 ? '57%' : `min(95%, ${length}ch)`} />
    </div>;
}

function AssistantText({ text, streaming }: { text: string; streaming: boolean }) {
    const display = convertLatexToMarkdownMath(text);
    const { mathPlugins, hasMath } = useMathPlugins(display);
    const components = useMemo(() => createMarkdownComponents(streaming), [streaming]);
    return (
        <div className={styles.markdownContent}>
            <Suspense fallback={<PendingMarkdown length={display.length} />}>
                <ReactMarkdown
                    remarkPlugins={hasMath && mathPlugins ? [remarkGfm, mathPlugins.remarkMath] : [remarkGfm]}
                    rehypePlugins={hasMath && mathPlugins ? [mathPlugins.rehypeKatex] : []}
                    components={components}
                >{display}</ReactMarkdown>
            </Suspense>
        </div>
    );
}

export const Message = memo(function Message({ message, streaming = false, bubbleRef }: {
    message: ChatMessage; streaming?: boolean; bubbleRef?: RefObject<HTMLDivElement>;
}) {
    const { attachments, message: text, role } = message;
    const setImagePreview = useUIStore(s => s.setImagePreview);
    const user = role === 'user';
    const contents = <>
        {attachments.length > 0 && <div className={styles.attachments} data-swipe-ignore="true">
            {attachments.map(({ id, url }, index) => (
                <button key={id} type="button" className={styles.attachment} onClick={() => setImagePreview(url)}
                    aria-haspopup="dialog" aria-label={`Открыть изображение ${index + 1} из ${attachments.length}`}>
                    <LoadingImage src={url} alt="" loading="lazy" decoding="async" />
                </button>
            ))}
        </div>}
        {text && (user ? <div className={styles.userMessage}>{linkify(text)}</div> : <AssistantText text={text} streaming={streaming} />)}
    </>;
    return (
        <div className={`${styles.chatItemWrapper} ${user ? styles.user : styles.assistant}`}>
            <div className={styles.chatItem}>
                <div className={user ? styles.userMessageContainer : styles.assistantMessage}>
                    {user ? <div ref={bubbleRef} className={styles.userBubble}>{contents}</div> : contents}
                    {text && !streaming && <div className={styles.iconsWrapper}>
                        <CopyButton className={styles.iconButton} text={text} label={user ? 'Скопировать сообщение' : 'Скопировать ответ'} />
                    </div>}
                </div>
            </div>
        </div>
    );
});
