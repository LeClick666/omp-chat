import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { IconClose } from '@/shared/icons/IconClose';
import { IconFolder } from '@/shared/icons/IconFolder';
import { Skeleton } from '@/shared/components/Skeleton';
import { addModal, useModalStore } from '@/shared/store/modal.store';
import { activeChatBusy, useUpdatesStore } from '@/shared/store/updates.store';
import { useUIStore } from '@/shared/store/ui.store';
import { thresholds } from '@/shared/store/autoCompact';
import { useCompletionStore } from '@/shared/store/completion.store';
import { useChatStore } from '@/shared/store/chat.store';
import { errorText, managed, ompUrl, request, updates, version } from '@/shared/services/omp';
import { ModalSettingsGeneral } from './_/components/ModalSettingsGeneral';
import styles from './ModalSettings.module.scss';

const paths = {
    tools: 'M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Zm1 5 3 3-3 3m6 0h4',
    steps: 'M9 6h11M9 12h8M9 18h11M4 6h.25M4 12h.25M4 18h.25',
    compact: 'M3 3l6 6m0-5v5H4m17 12-6-6m0 5v-5h5M3 21l6-6m0 5v-5H4M21 3l-6 6m0-5v5h5',
    resume: 'M3.5 10a8.6 8.6 0 1 1 1.7 7.6M3.5 5.5V10H8m4-2v4l3 2',
    sound: 'M11 4 6 8H3v8h3l5 4zm4 5a4.5 4.5 0 0 1 0 6m3-9a8.5 8.5 0 0 1 0 12',
    bell: 'M18 9a6 6 0 1 0-12 0c0 3.8-.9 5-2 6.6A1.5 1.5 0 0 0 5.2 18h13.6a1.5 1.5 0 0 0 1.2-2.4C18.9 14 18 12.8 18 9ZM10 21a3.7 3.7 0 0 0 4 0',
    info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-9v.25',
    updates: 'M20 5v5h-5m5 0a8.3 8.3 0 0 0-15-3M4 19v-5h5m-5 0a8.3 8.3 0 0 0 15 3',
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v2a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-2',
    external: 'M6 18 18 6M7 6h11v11',
};

function Glyph({ icon }: { icon: keyof typeof paths }) {
    return <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75"
        stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d={paths[icon]} /></svg>;
}

function Choice<T extends string | number>({ icon, label, help, options, value, onChange }: {
    icon: 'tools' | 'steps' | 'compact'; label: string; help?: string; options: readonly (readonly [T, string, string?])[];
    value: T; onChange: (value: T) => void;
}) {
    const id = useId();
    return (
        <div className={`${styles.row} ${styles.choice}`} role="radiogroup" aria-labelledby={id}
            aria-describedby={help ? `${id}-help` : undefined}>
            <Glyph icon={icon} />
            <span><span id={id}>{label}</span>{help && <small id={`${id}-help`}>{help}</small>}</span>
            <div className={icon === 'compact' ? `${styles.segments} ${styles.thresholds}` : styles.segments}>
                {options.map(([key, text, hint]) => (
                    <label key={key} title={hint}>
                        <input type="radio" name={id} value={key} checked={value === key} aria-description={hint}
                            onChange={() => onChange(key)} />
                        <span>{text}</span>
                    </label>
                ))}
            </div>
        </div>
    );
}

function Switch({ icon, label, help, checked, disabled, onChange }: {
    icon: 'resume' | 'sound' | 'bell' | 'steps' | 'updates'; label: string; help?: string; checked: boolean | null; disabled?: boolean;
    onChange: (enabled: boolean) => void;
}) {
    const id = useId();
    return (
        <label className={styles.row}>
            <Glyph icon={icon} />
            <span>{label}{help && <small id={id} role="status">{help}</small>}</span>
            {checked === null ? <span role="status" aria-label={`Загрузка: ${label}`}>
                <Skeleton width={40} height={24} />
            </span> : <input className={styles.switch} type="checkbox" role="switch" aria-label={label}
                aria-describedby={help ? id : undefined} checked={checked} disabled={disabled}
                onChange={event => onChange(event.currentTarget.checked)} />}
        </label>
    );
}

function CompletionSettings() {
    const { sound, setSound, notifications, setNotifications, permission, requesting } = useCompletionStore();
    const unavailable = permission === 'unsupported' || permission === 'denied';
    const help = permission === 'unsupported' ? 'В этом браузере уведомления недоступны.'
        : permission === 'denied' ? 'Разрешите уведомления в настройках сайта в браузере.'
        : requesting ? 'Разрешите уведомления в окне браузера.'
        : 'Для фоновых чатов, без текста переписки.';
    return (
        <fieldset>
            <legend>Когда ответ готов</legend>
            <div className={styles.group}>
                <Switch icon="sound" label="Звуковой сигнал" checked={sound} onChange={setSound}
                    disabled={typeof AudioContext === 'undefined'} />
                <Switch icon="bell" label="Уведомления браузера" help={help} checked={notifications && permission === 'granted'}
                    disabled={unavailable || requesting} onChange={setNotifications} />
                <div className={styles.noticeHelp}>
                    Уведомления OMP Web включаются отдельно. Чтобы не получать дубликаты,
                    отключите <strong>Settings → Notifications → Enable notifications</strong> в{' '}
                    <a href={ompUrl} target="_blank" rel="noopener noreferrer" className={styles.notes}
                        title={ompUrl}>OMP Web <Glyph icon="external" /></a> в этом браузере.
                </div>
            </div>
        </fieldset>
    );
}

function UpdateDialog({ id, close }: { id: string; close: () => void }) {
    const { release, stage, install, chatsBusy } = useUpdatesStore();
    const activeBusy = useChatStore(activeChatBusy);
    const busy = activeBusy || chatsBusy;
    const pending = stage === 'installing' || stage === 'restarting';
    const installed = stage === 'restartFailed' || stage === 'ready';
    const cancel = useRef<HTMLButtonElement>(null);
    const notes = useRef<HTMLAnchorElement>(null);
    const approve = useRef<HTMLButtonElement>(null);
    const beginInstall = async () => {
        useModalStore.getState().setDismissible(id, false);
        await install();
        const current = useUpdatesStore.getState().stage;
        if (current !== 'installing' && current !== 'restarting') {
            useModalStore.getState().setDismissible(id, true);
        }
    };
    useLayoutEffect(() => {
        const previous = document.activeElement;
        cancel.current?.focus();
        return () => { if (previous instanceof HTMLElement) previous.focus({ preventScroll: true }); };
    }, []);
    useLayoutEffect(() => {
        if (pending) notes.current?.focus({ preventScroll: true });
    }, [pending]);

    if (!release) return null;
    return (
        <div className={`${styles.modal} ${styles.updateDialog}`} data-swipe-ignore="true" aria-busy={pending ? 'true' : 'false'} onKeyDown={event => {
            if (event.key === 'Escape' && !pending) close();
            if (event.key !== 'Tab') return;
            const first = notes.current;
            const last = pending ? first : busy ? cancel.current : approve.current;
            if (event.target !== (event.shiftKey ? first : last)) return;
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
        }}>
            <header className={styles.header}>
                <h2>Обновление OMP Chat</h2>
            </header>
            <div className={styles.body}>
                <div className={styles.release}>
                    <strong>v{version} → v{release.version}</strong>
                    <a ref={notes} href={release.url} target="_blank" rel="noopener noreferrer" className={styles.notes}>
                        Что нового на GitHub <Glyph icon="external" />
                    </a>
                </div>
                <p>После обновления страница перезагрузится. Неотправленные вложения будут потеряны.</p>
                {stage === 'failed' && <p role="alert">Не удалось установить обновление. Попробуйте ещё раз позже.</p>}
                {stage === 'restartFailed' && <p role="alert">Не удалось дождаться перезапуска. Откройте OMP Chat с ярлыка или проверьте запуск ещё раз.</p>}
                <div role="status">
                    {stage === 'installing' ? 'Устанавливаю обновление…'
                        : stage === 'restarting' ? 'Жду перезапуска OMP Chat…'
                        : busy ? 'Дождитесь завершения работы в чатах.'
                        : stage === 'ready' ? 'Обновление установлено. Можно перезагрузить страницу.' : null}
                </div>
                {pending && <div className={styles.progress} role="progressbar" aria-label="Обновление OMP Chat"
                    aria-valuetext={stage === 'installing' ? 'Установка обновления' : 'Перезапуск OMP Chat'}>
                    <span />
                </div>}
                <div className={styles.actions}>
                    <button ref={cancel} type="button" className={styles.action} disabled={pending} onClick={close}>
                        {installed ? 'Закрыть' : 'Отмена'}
                    </button>
                    <button ref={approve} type="button" className={`${styles.action} ${styles.primary}`}
                        disabled={pending || busy} onClick={() => void beginInstall()}>
                        {stage === 'restartFailed' ? 'Проверить запуск' : stage === 'ready' ? 'Перезагрузить страницу' : 'Установить и перезапустить'}
                    </button>
                </div>
            </div>
        </div>
    );
}

export function openUpdateDialog() {
    const { checking, release, stage } = useUpdatesStore.getState();
    if (!managed || !release || checking) return;
    if (stage === 'idle') useUpdatesStore.setState({ stage: 'review' });
    addModal(({ id, close }) => <UpdateDialog id={id} close={close} />, {
        label: 'Обновление OMP Chat',
        dismissible: true,
        onClose() {
            const { stage } = useUpdatesStore.getState();
            if (stage === 'review' || stage === 'failed') useUpdatesStore.setState({ stage: 'idle' });
        },
    });
}

function UpdateSettings() {
    const { automatic, setAutomatic, release, check, checking, checkFailed, stage } = useUpdatesStore();
    const installed = stage === 'restartFailed' || stage === 'ready';
    return (
        <fieldset>
            <legend>Обновления</legend>
            <div className={styles.group}>
                <div className={styles.row}>
                    <Glyph icon="info" />
                    <span>OMP Chat · v{version}
                        <small role="status" aria-label={checking ? 'Проверка обновлений' : undefined}>
                            {checking ? <Skeleton width="min(100%, 150px)" height={11} /> :
                                release === null && !checkFailed ? 'Установлена последняя версия.' : null}
                        </small>
                    </span>
                    {updates && !installed && (
                        <button type="button" className={styles.action} aria-label="Проверить обновления"
                            disabled={checking} onClick={() => void check()}>Проверить</button>
                    )}
                </div>
                {release && (
                    <div className={`${styles.row} ${styles.newVersion}`}>
                        <Glyph icon="download" />
                        <span>{installed ? 'Установлена' : 'Доступна'} версия {release.version}
                            <small><a className={styles.notes} href={release.url} target="_blank" rel="noopener noreferrer">
                                {managed ? 'Что нового' : 'Открыть релиз на GitHub'} <Glyph icon="external" />
                            </a></small>
                        </span>
                        {managed && <button type="button" className={`${styles.action} ${styles.primary}`}
                            aria-haspopup="dialog" disabled={checking} onClick={() => {
                                useModalStore.getState().closeTop();
                                openUpdateDialog();
                            }}>{installed ? 'Проверить запуск' : 'Обновить'}</button>}
                    </div>
                )}
                <Switch icon="updates" label="Проверять обновления автоматически"
                    help={updates ? 'Показывать новую версию над лимитами аккаунтов. Установка — только с вашего согласия.'
                        : 'Канал GitHub пока не подключён. Выбор сохранится для будущих выпусков.'}
                    checked={automatic} onChange={setAutomatic} />
            </div>
            {checkFailed && <p role="alert">Не удалось проверить обновления. Попробуйте ещё раз позже.</p>}
        </fieldset>
    );
}

const toolOptions = [
    ['full', 'Все', 'Все инструменты OMP'],
    ['basic', 'Базовые', 'Чтение, терминал и правки'],
    ['none', 'Нет', 'Без инструментов'],
] as const;
const displayOptions = [['compact', 'Кратко'], ['expanded', 'С деталями'], ['hidden', 'Скрыто']] as const;
const compactOptions = thresholds.map(n => [n, `${n}%`, n === 80 ? 'По умолчанию' : undefined] as const);

function ChatSettings() {
    const tools = useChatStore(s => s.tools);
    const toolDisplay = useUIStore(s => s.toolDisplay);
    const setToolDisplay = useUIStore(s => s.setToolDisplay);
    const singleWorkBlock = useUIStore(s => s.singleWorkBlock);
    const setSingleWorkBlock = useUIStore(s => s.setSingleWorkBlock);
    const autoCompact = useUIStore(s => s.autoCompact);
    const setAutoCompact = useUIStore(s => s.setAutoCompact);
    const [autoResume, setAutoResume] = useState<boolean | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        const controller = new AbortController();
        request<{ autoResumeSessions: boolean }>('web-settings', 'GET', undefined, controller.signal)
            .then(data => setAutoResume(data.autoResumeSessions))
            .catch(error => { if (!controller.signal.aborted) setError(errorText(error)); });
        return () => controller.abort();
    }, []);

    async function changeAutoResume(enabled: boolean) {
        setSaving(true);
        setError('');
        try {
            await request('web-settings', 'PUT', { autoResumeSessions: enabled });
            setAutoResume(enabled);
        } catch (error) {
            setError(errorText(error));
        } finally {
            setSaving(false);
        }
    }

    return (
        <fieldset>
            <legend>Чаты и инструменты</legend>
            <div className={styles.group}>
                <Choice icon="tools" label="Инструменты для новых чатов" value={tools}
                    options={toolOptions} onChange={tools => useChatStore.setState({ tools })} />
                <Choice icon="steps" label="Ход работы инструментов" value={toolDisplay}
                    options={displayOptions} onChange={setToolDisplay} />
                <Switch icon="steps" label="Только один раскрытый ход работы"
                    help="При открытии нового блока предыдущий сворачивается."
                    checked={singleWorkBlock} onChange={setSingleWorkBlock} />
                <Choice icon="compact" label="Автокомпакт" value={autoCompact} options={compactOptions}
                    help={autoCompact === 100 ? 'OMP может сжать контекст раньше, чтобы не превысить лимит.'
                        : 'Сжимать контекст после ответа, когда он заполнен на выбранный процент.'}
                    onChange={threshold => {
                        setAutoCompact(threshold);
                        const { chatId, running, checkAutoCompact } = useChatStore.getState();
                        if (chatId && !running && threshold < autoCompact) void checkAutoCompact(chatId);
                    }} />
                <Switch icon="resume" label="Возобновлять активные сессии"
                    help={saving ? 'Сохранение…' : 'После перезапуска OMP Web.'}
                    checked={error ? !!autoResume : autoResume} disabled={saving || autoResume === null} onChange={changeAutoResume} />
            </div>
            {error && <p role="alert">{error}</p>}
        </fieldset>
    );
}

export function ModalSettings() {
    const close = useModalStore(s => s.closeTop);
    const workspace = useChatStore(s => s.cwd);
    const closeButton = useRef<HTMLButtonElement>(null);
    const webLink = useRef<HTMLAnchorElement>(null);
    useLayoutEffect(() => {
        const previous = document.activeElement;
        closeButton.current?.focus({ preventScroll: true });
        return () => { if (previous instanceof HTMLElement) previous.focus({ preventScroll: true }); };
    }, []);

    return (
        <div className={styles.modal} onKeyDown={event => {
            if (event.key !== 'Tab') return;
            const first = closeButton.current;
            const last = webLink.current;
            if (event.target !== (event.shiftKey ? first : last)) return;
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
        }}>
            <header className={styles.header}>
                <h2>Настройки</h2>
                <button ref={closeButton} type="button" className={styles.close} onClick={close} aria-label="Закрыть настройки">
                    <IconClose size={20} fill="currentColor" />
                </button>
            </header>
            <div className={styles.body} data-swipe-ignore="true">
                <ModalSettingsGeneral />
                <ChatSettings />
                <CompletionSettings />
                <UpdateSettings />
            </div>
            <footer className={styles.footer}>
                <IconFolder />
                <div className={styles.folder} title={workspace}>
                    Рабочая папка
                    <span dir="rtl"><bdi dir="ltr">{workspace}</bdi></span>
                </div>
                <a ref={webLink} href={ompUrl} target="_blank" rel="noopener noreferrer"
                    aria-label="Открыть OMP Web" title="Модели, провайдеры и другие настройки OMP Web">
                    OMP Web <Glyph icon="external" />
                </a>
            </footer>
        </div>
    );
}
