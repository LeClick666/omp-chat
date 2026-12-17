import type { RefObject } from 'preact';
import { memo } from 'preact/compat';
import { Dropdown } from '@/shared/components/Dropdown';
import { IconSuccess } from '@/shared/icons/IconSuccess';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { IconClose } from '@/shared/icons/IconClose';
import { IconImage } from '@/shared/icons/IconImage';
import { usePromptDraft } from '@/shared/hooks/usePromptDraft';
import { linksIn } from '@/shared/utils/links';
import { averageRate, type Generation } from '@/shared/utils/tokenRate';
import { IconArrowUp } from '@/shared/icons/IconArrowUp';
import { IconPaperclip } from '@/shared/icons/chat/IconPaperclip';
import { IconSend } from '@/shared/icons/chat/IconSend';
import { IconStop } from '@/shared/icons/IconStop';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { useChatStore } from '@/shared/store/chat.store';
import { imageTypes, useAttachedFiles } from './_/hooks/useAttachedFiles';
import { useMessageSubmit } from './_/hooks/useMessageSubmit';
import { AttachedFiles } from './_/components/AttachedFiles';
import { AskPanel } from './_/components/AskPanel';
import { ContextButton } from './_/components/ContextButton';
import styles from './PromptInput.module.scss';

const levels: Record<string, string> = {
    off: 'Без рассуждений', minimal: 'Минимум', low: 'Низкий', medium: 'Средний', high: 'Высокий',
    xhigh: 'Очень высокий', max: 'Максимум', persistent: 'Постоянный',
};

const ThinkingLevel = memo(function ThinkingLevel() {
    const models = useChatStore(s => s.models);
    const model = useChatStore(s => s.model) ?? models?.defaultModel;
    const level = useChatStore(s => s.thinkingLevel);
    const disabled = useChatStore(s => s.pending || s.running || s.loading || !!s.connectionError);
    const change = useChatStore(s => s.changeThinking);
    const options = models?.modelList.find(m => m.id === model?.modelId && m.provider === model.provider)?.thinkingLevels;
    if (!options?.length) return null;
    const label = 'Уровень рассуждений';
    const current = levels[level] || level || 'По умолчанию';
    const items = options.map((value, index) => ({
        id: value,
        icon: <span className={styles.effortBars} aria-hidden="true">
            {options.map((step, i) => step !== 'off' && <i key={step} style={{ height: 4 + 2 * i }}
                className={i <= index ? styles.filled : undefined} />)}
        </span>,
        children: levels[value] ?? value,
        rightIcon: value === level ? <IconSuccess /> : undefined,
        disabled,
        onSelect: () => { if (value !== level) void change(value); },
    }));
    return <Dropdown items={items} selection={{ label, value: level }} placement="top-left"
        trigger={({ isOpen, toggle, ref }) => (
            <button type="button" ref={ref} className={styles.thinking} disabled={disabled}
                aria-label={`${label}: ${current}`} aria-haspopup="listbox" aria-expanded={isOpen} onClick={toggle}
                onKeyDown={event => {
                    if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                        event.preventDefault();
                        toggle();
                    }
                }}>
                <span>{current}</span><IconChevronDown />
            </button>
        )} />;
});

const PromptQueue = memo(function PromptQueue() {
    const queue = useChatStore(s => s.queue);
    const steer = useChatStore(s => s.steerQueued);
    const remove = useChatStore(s => s.removeQueued);
    const pending = useChatStore(s => s.pending);
    if (!queue.length) return null;
    return <section className={styles.queue} aria-label="Очередь сообщений">
        <header aria-live="polite">В очереди · {queue.length}<span>По одному, после ответа</span></header>
        <ol>
            {queue.map((message, index) => <li key={index}>
                <span>{index + 1}</span>
                <div title={message}>{message || 'Изображение'}</div>
                <button type="button" className={styles.steer} disabled={pending} onClick={() => steer(message)}
                    aria-label={`Отправить сейчас (steer): ${index + 1}`} title="Отправить сейчас как уточнение (steer)">
                    <IconSend />
                </button>
                <button type="button" disabled={pending} onClick={() => remove(message)}
                    aria-label={`Убрать из очереди: ${index + 1}`} title="Убрать из очереди"><IconClose size={16} /></button>
            </li>)}
        </ol>
    </section>;
});

const GenerationSpeed = memo(function GenerationSpeed() {
    const saved = useChatStore(s => s.generation);
    const reply = useChatStore(s => s.running && !s.compacting && !s.connectionError && !s.error && s.partial?.message?.message
        ? s.partial.message.id : null);
    const [live, setLive] = useState<Generation | null>(null);

    useLayoutEffect(() => {
        if (!reply) return;
        setLive(null);
        let closed = false;
        let timer: number;
        // Only the in-flight answer needs a local estimate. Once committed,
        // its provider usage and duration are already included in the history.
        void import('gpt-tokenizer/encoding/o200k_base').then(({ createIncrementalCounter }) => {
            if (closed) return;
            const counter = createIncrementalCounter({ disallowedSpecial: new Set<string>() });
            let previous = '';
            timer = window.setInterval(() => {
                const partial = useChatStore.getState().partial;
                if (!partial?.message || partial.message.id !== reply) return;
                const text = partial.message.message;
                if (text === previous) return;
                previous = text;
                const duration = Date.now() - partial.startedAt;
                if (duration > 0) setLive({ tokens: counter.update(text), duration });
            }, 500);
        }, error => console.warn('Не удалось загрузить счётчик токенов', error));
        return () => {
            closed = true;
            clearInterval(timer);
        };
    }, [reply]);

    const estimate = reply || !saved ? live : null;
    const rate = averageRate(saved, estimate);
    if (rate === null) return null;
    return <small className={styles.generationSpeed} title="Средняя скорость генерации в этом чате">
        {estimate && '≈ '}{rate.toFixed(1).replace('.', ',')} ток/с
    </small>;
});

function DraftLinks({ value }: { value: string }) {
    const links = useMemo(() => Array.from(linksIn(value)), [value]);
    if (!links.length) return null;
    return <div className={styles.links}>
        {links.map(({ index, text, href }) => <a key={index} href={href} target="_blank" rel="noopener noreferrer"
            title={href}><span>{text}</span><span aria-hidden="true">↗</span></a>)}
    </div>;
}

export function PromptInput({ sendOrigin }: { sendOrigin: RefObject<DOMRect> }) {
    const input = useRef<HTMLTextAreaElement>(null);
    const box = useRef<HTMLDivElement>(null);
    const { value, update, sent } = usePromptDraft();
    const { files, fileInput, setFiles, addFiles, dragging } = useAttachedFiles();
    const { submit, pending } = useMessageSubmit();
    const running = useChatStore(s => s.running && !s.compacting);
    const queueing = useChatStore(s => s.running || !!s.queue.length);
    const notReady = useChatStore(s => s.loading || !!s.connectionError);
    const stop = useChatStore(s => s.stop);
    const filled = !!value.trim() || !!files.length;
    const disabled = pending || notReady || !filled;
    const sendLabel = queueing ? 'Добавить в очередь' : 'Отправить';

    useLayoutEffect(() => {
        const observer = new ResizeObserver(() => {
            document.documentElement.style.setProperty('--prompt-input-height', `${box.current!.offsetHeight}px`);
        });
        observer.observe(box.current!);
        return () => {
            observer.disconnect();
            sendOrigin.current = null;
        };
    }, [sendOrigin]);
    useLayoutEffect(() => {
        const area = input.current!;
        area.style.height = 'auto';
        area.style.height = `${area.scrollHeight}px`;
    }, [value]);

    const send = async () => {
        if (disabled) return;
        const origin = queueing || window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? null : input.current!.getBoundingClientRect();
        sendOrigin.current = origin;
        if (await submit(value, files)) {
            sent();
            setFiles([]);
            input.current?.focus();
        } else if (sendOrigin.current === origin) {
            sendOrigin.current = null;
        }
    };

    return (
        <div className={styles.promptInput} ref={box} data-swipe-ignore="true">
            {dragging && <div className={styles.dropOverlay}><div className={styles.dropOverlayInner}>
                <IconImage color="currentColor" /> Отпустите, чтобы прикрепить изображение
            </div></div>}
            <AskPanel />
            <PromptQueue />
            <AttachedFiles files={files} disabled={pending} remove={index => setFiles(files.filter((_, i) => i !== index))} />
            <DraftLinks value={value} />
            <textarea id="prompt" ref={input} className={styles.textarea} rows={1} maxLength={140000}
                placeholder={queueing ? 'Enter — добавить в очередь' : 'Спросите что-нибудь…'}
                aria-label="Сообщение" value={value} readOnly={pending}
                onInput={event => update(event.currentTarget.value)}
                onKeyDown={event => {
                    if (event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && !event.isComposing) {
                        event.preventDefault();
                        void send();
                    }
                }} />
            <div className={styles.promptInputBottom}>
                <div className={styles.promptInputBottomLeft}>
                    <div className={styles.iconGroup}>
                        <input type="file" hidden multiple ref={fileInput} accept={imageTypes.join(',')}
                            onChange={({ currentTarget }) => {
                                if (currentTarget.files) addFiles(currentTarget.files);
                                currentTarget.value = '';
                            }} />
                        <button className={styles.button} disabled={pending} onClick={() => fileInput.current?.click()} aria-label="Прикрепить изображение">
                            <IconPaperclip />
                        </button>
                    </div>
                    <ThinkingLevel />
                    <ContextButton />
                </div>
                <div className={styles.actions}>
                    {running && <button className={styles.buttonSend} onClick={stop} disabled={pending}
                        aria-label="Остановить генерацию" title="Остановить генерацию"><IconStop /></button>}
                    {(!running || filled) && <button className={styles.buttonSend} onClick={send} disabled={disabled}
                        aria-label={sendLabel} title={sendLabel}><IconArrowUp /></button>}
                </div>
            </div>
            <GenerationSpeed />
        </div>
    );
}
