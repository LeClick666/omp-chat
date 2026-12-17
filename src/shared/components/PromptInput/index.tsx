import type { RefObject } from 'preact';
import { memo } from 'preact/compat';
import { Dropdown } from '@/shared/components/Dropdown';
import { Skeleton } from '@/shared/components/Skeleton';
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
import { modelLoading, useChatStore } from '@/shared/store/chat.store';
import { insertionIndex } from '@/shared/store/queueEdit';
import { imageTypes, useAttachedFiles } from './_/hooks/useAttachedFiles';
import { useMessageSubmit } from './_/hooks/useMessageSubmit';
import { AttachedFiles } from './_/components/AttachedFiles';
import { AskPanel } from './_/components/AskPanel';
import { ContextButton } from './_/components/ContextButton';
import { SubagentPanel } from './_/components/SubagentPanel';
import styles from './PromptInput.module.scss';

const levels: Record<string, string> = {
    off: 'Без рассуждений', auto: 'Авто', minimal: 'Минимум', low: 'Низкий', medium: 'Средний', high: 'Высокий',
    xhigh: 'Очень высокий', max: 'Максимум', persistent: 'Постоянный',
};

const ThinkingLevel = memo(function ThinkingLevel() {
    const models = useChatStore(s => s.models);
    const model = useChatStore(s => s.next?.model ?? s.model) ?? models?.defaultModel;
    const level = useChatStore(s => s.next?.thinkingLevel ?? s.thinkingLevel);
    const deferred = useChatStore(s => s.next?.thinkingLevel !== undefined && s.next.thinkingLevel !== s.thinkingLevel);
    const disabled = useChatStore(s => s.pending || s.loading || !!s.connectionError);
    const change = useChatStore(s => s.changeThinking);
    const loading = useChatStore(modelLoading);
    if (loading) return <div className={styles.thinking} role="status" aria-label="Загрузка уровня рассуждений">
        <Skeleton width={94} height={10} />
    </div>;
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
                title={deferred ? 'Со следующего запроса' : label} aria-description={deferred ? 'Со следующего запроса' : undefined}
                aria-label={`${label}: ${current}`} aria-haspopup="listbox" aria-expanded={isOpen} onClick={toggle}
                onKeyDown={event => {
                    if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                        event.preventDefault();
                        toggle();
                    }
                }}>
                <span>{current}</span>{deferred && <i className={styles.deferred} aria-hidden="true" />}<IconChevronDown />
            </button>
        )} />;
});

function Pencil() {
    return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m15.5 5.5 3 3m-15 12 4.7-1.2L20 7.5a2.48 2.48 0 0 0-3.5-3.5L4.7 15.8z" />
    </svg>;
}

const PromptQueue = memo(function PromptQueue({ pending }: { pending: boolean }) {
    const queue = useChatStore(s => s.queue);
    const edit = useChatStore(s => s.queueEdit);
    const start = useChatStore(s => s.editQueued);
    const cancel = useChatStore(s => s.cancelEdit);
    const steer = useChatStore(s => s.steerQueued);
    const remove = useChatStore(s => s.removeQueued);
    const retry = useChatStore(s => s.retryQueue);
    const error = useChatStore(s => s.next?.error);
    const deferred = useChatStore(s => !!s.next?.model || !!s.next?.thinkingLevel);
    const current = edit ? insertionIndex(edit.before, queue) : -1;
    const rows = edit ? queue.toSpliced(current, 0, ...edit.items.map(item => item.message)) : queue;
    if (!rows.length) return null;
    return <section className={styles.queue} aria-label="Очередь сообщений">
        <header aria-live="polite">
            {edit ? <>
                <strong><Pencil />Редактирование · № {current + 1}</strong>
                <button type="button" disabled={pending} onClick={cancel} title="Отменить редактирование (Esc)">Отмена</button>
            </> : <>В очереди · {rows.length}<span>{deferred ? 'Новые настройки со следующего запроса' : 'По одному, после ответа'}</span></>}
        </header>
        <ol>
            {rows.map((message, index) => <li key={index} aria-current={index === current || undefined}>
                <span>{index + 1}</span>
                <div title={message}>{message || 'Изображение'}</div>
                {edit ? index === current && <small>В редакторе</small> : <>
                    <button type="button" className={styles.steer} disabled={pending} onClick={() => steer(index)}
                        aria-label={`Отправить сейчас (steer): ${index + 1}`} title="Отправить сейчас как уточнение (steer)">
                        <IconSend />
                    </button>
                    <button type="button" disabled={pending} onClick={() => start(index)}
                        aria-label={`Редактировать в очереди: ${index + 1}`} title="Редактировать запрос"><Pencil /></button>
                    <button type="button" disabled={pending} onClick={() => remove(index)}
                        aria-label={`Убрать из очереди: ${index + 1}`} title="Убрать из очереди"><IconClose size={16} /></button>
                </>}
            </li>)}
        </ol>
        {edit?.items[0].imagesDropped && <p role="alert">OMP не вернул большое вложение. Прикрепите его заново.</p>}
        {!edit && error && <p role="alert" className={styles.queueError}>
            <span>Очередь приостановлена: {error}</span>
            <button type="button" disabled={pending} onClick={retry}>Повторить</button>
        </p>}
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
    const edit = useChatStore(s => s.queueEdit);
    const cancel = useChatStore(s => s.cancelEdit);
    const { value, update, sent } = usePromptDraft(edit);
    const { files, fileInput, setFiles, addFiles, dragging } = useAttachedFiles(edit);
    const { submit, pending } = useMessageSubmit();
    const running = useChatStore(s => s.running && !s.compacting);
    const queueing = useChatStore(s => s.running || !!s.queue.length);
    const notReady = useChatStore(s => s.loading || !!s.connectionError);
    const stop = useChatStore(s => s.stop);
    const filled = !!value.trim() || !!files.length;
    const disabled = pending || notReady || !filled || (!!edit?.items[0].imagesDropped && !files.length);
    const sendLabel = edit ? 'Сохранить в очереди' : queueing ? 'Добавить в очередь' : 'Отправить';

    useLayoutEffect(() => {
        if (!edit) return;
        const area = input.current!;
        area.focus({ preventScroll: true });
        area.setSelectionRange(area.value.length, area.value.length);
    }, [edit?.token]);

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
        const origin = edit || queueing || window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? null : input.current!.getBoundingClientRect();
        sendOrigin.current = origin;
        if (await submit(value, files)) {
            if (!edit) {
                sent();
                setFiles([]);
            }
            input.current?.focus();
        } else if (sendOrigin.current === origin) {
            sendOrigin.current = null;
        }
    };

    return <div ref={box} className={styles.composer} data-swipe-ignore="true">
        <SubagentPanel />
        <div className={styles.promptInput}>
            {dragging && <div className={styles.dropOverlay}><div className={styles.dropOverlayInner}>
                <IconImage color="currentColor" /> Отпустите, чтобы прикрепить изображение
            </div></div>}
            <AskPanel />
            <PromptQueue pending={pending || notReady} />
            <AttachedFiles files={files} disabled={pending} remove={index => setFiles(files.filter((_, i) => i !== index))} />
            <DraftLinks value={value} />
            <textarea id="prompt" ref={input} className={styles.textarea} rows={1} maxLength={140000}
                placeholder={edit ? 'Enter — сохранить в очереди' : queueing ? 'Enter — добавить в очередь' : 'Спросите что-нибудь…'}
                aria-label={edit ? 'Редактирование запроса' : 'Сообщение'} value={value} readOnly={pending}
                onInput={event => update(event.currentTarget.value)}
                onKeyDown={event => {
                    if (edit && event.key === 'Escape' && !event.isComposing && !pending) {
                        event.preventDefault();
                        void cancel();
                    }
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
    </div>;
}
