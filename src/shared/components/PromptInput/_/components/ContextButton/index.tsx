import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { UsageRing } from '@/shared/components/UsageRing';
import { useProviderUsage } from '@/shared/hooks/useProviderUsage';
import type { UsageWindow } from '@/shared/services/omp';
import { useChatStore } from '@/shared/store/chat.store';
import { useUIStore } from '@/shared/store/ui.store';
import { accountLabel, percent, resetAt, resetTime } from '@/shared/utils/usage';
import { contextStats } from './context';
import styles from './ContextButton.module.scss';

const tokens = new Intl.NumberFormat('ru-RU');
const windows = { fiveHour: '5 часов', sevenDay: '7 дней', monthly: '30 дней' } as const;

function useContextInfo() {
    const models = useChatStore(s => s.models);
    const model = useChatStore(s => s.model) ?? models?.defaultModel;
    const option = models?.modelList.find(m => m.id === model?.modelId && m.provider === model.provider);
    const usage = useChatStore(s => s.contextUsage);
    const newChat = useChatStore(s => !s.chatId);
    return {
        model: option?.name ?? model?.modelId, provider: model?.provider, maxOutput: option?.maxTokens,
        ...contextStats(usage, option?.contextWindow, newChat),
    };
}

function Quota({ label, usage, generatedAt }: { label: string; usage: UsageWindow; generatedAt: number }) {
    const reset = resetAt(usage, generatedAt);
    const fill = percent(usage.percent);
    return <div className={styles.quota}>
        <div className={styles.row}>
            <span>{label}</span>
            {reset !== null && <small>Сброс {resetTime.format(reset)}</small>}
            <b title="Использовано">{fill}%</b>
        </div>
        <div className={styles.bar}><div style={{ width: `${fill}%`, backgroundColor: fill === 100 ? 'var(--red-color)' : undefined }} /></div>
    </div>;
}

function ProviderLimits({ provider }: { provider: string }) {
    const { data, failed } = useProviderUsage();
    const [account, setAccount] = useState(0);
    if (failed) return <p role="alert">Не удалось загрузить лимиты провайдера.</p>;
    if (!data) return <p role="status">Загружаю лимиты…</p>;
    const reports = data.reports.filter(r => r.provider === provider && (r.fiveHour || r.sevenDay || r.monthly));
    const report = reports[account] ?? reports[0];
    if (!report) return <p>Провайдер не передал данные о лимитах.</p>;
    return <>
        {reports.length > 1 && <select aria-label="Аккаунт провайдера" value={account}
            onChange={event => setAccount(Number(event.currentTarget.value))}>
            {reports.map((item, index) => {
                const label = accountLabel(item.accountLabel);
                return <option key={index} value={index}>
                    {['Аккаунт ' + (index + 1), label, item.bucket || item.plan].filter(Boolean).join(' · ')}
                </option>;
            })}
        </select>}
        {(Object.keys(windows) as (keyof typeof windows)[]).map(key => {
            const usage = report[key];
            return usage && <Quota key={key} label={windows[key]} usage={usage} generatedAt={data.generatedAt} />;
        })}
    </>;
}

function CompactButton() {
    const compact = useChatStore(s => s.compact);
    const busy = useChatStore(s => s.manualCompact || s.compacting);
    const disabled = useChatStore(s => !s.chatId || !s.messages.length || s.running || s.pending ||
        s.loading || !!s.connectionError || !!s.queue.length || !!s.queueEdit);
    const notice = useChatStore(s => s.compactNotice);
    const error = useChatStore(s => s.error);
    const [requested, setRequested] = useState(false);
    return <>
        <button type="button" className={styles.compact} disabled={disabled || busy}
            onClick={() => {
                setRequested(true);
                void compact();
            }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M2 2l4 4m0-4v4H2m12 8-4-4m0 4v-4h4" />
            </svg>
            {busy ? 'Сжимаю контекст…' : 'Сжать контекст'}
        </button>
        {requested && error && <p role="alert">{error}</p>}
        {notice && !busy && <p role="status">{notice}</p>}
    </>;
}

function ContextDetails() {
    const { model, provider, used, free, capacity, maxOutput, estimated, fill } = useContextInfo();
    const loading = useChatStore(s => s.loading);
    const autoCompact = useUIStore(s => s.autoCompact);
    return <div className={styles.panel} data-swipe-ignore="true">
        <section>
            <div className={styles.row}><h3>Контекст чата</h3><span>{model}</span></div>
            <div className={styles.row}>
                <span>{used != null ? tokens.format(used) : '—'} из {capacity ? tokens.format(capacity) : '—'} токенов</span>
                <b>{fill !== null ? `${fill}%` : '—'}</b>
            </div>
            <div className={styles.bar}><div style={{ width: `${fill ?? 0}%` }} /></div>
            {free !== null && <div className={styles.row}>
                <span>Свободно</span><b>{tokens.format(free)}</b>
            </div>}
            {maxOutput != null && <div className={styles.row}>
                <span>Максимум на ответ</span><b>{tokens.format(maxOutput)}</b>
            </div>}
            <div className={styles.row}><span>Автокомпакт</span><b>при {autoCompact}%</b></div>
            {estimated && <p>Оценка по последним сохранённым данным чата.</p>}
            {used == null && <p>{loading ? 'Загружаю контекст…' : 'Расход контекста пока неизвестен.'}</p>}
            <CompactButton />
        </section>
        {provider && <section>
            <div className={styles.row}><h3>Лимиты провайдера</h3><span>{provider}</span></div>
            <ProviderLimits key={provider} provider={provider} />
        </section>}
    </div>;
}

export function ContextButton() {
    const { fill } = useContextInfo();
    const label = fill === null ? 'Контекст и лимиты' : `Контекст и лимиты · занято ${fill}%`;
    const id = useId();
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const hint = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        if (!open) return;
        const button = trigger.current!;
        const box = hint.current!;
        const position = () => {
            const rect = button.getBoundingClientRect();
            const center = rect.left + rect.width / 2;
            const left = Math.max(12, Math.min(center - box.offsetWidth / 2, innerWidth - box.offsetWidth - 12));
            const above = rect.top - 22;
            const below = innerHeight - rect.bottom - 22;
            const flip = above < 350 && below > above;
            box.toggleAttribute('data-below', flip);
            box.style.left = `${left}px`;
            box.style.top = flip ? `${rect.bottom + 10}px` : 'auto';
            box.style.bottom = flip ? 'auto' : `${innerHeight - rect.top + 10}px`;
            box.style.setProperty('--tip', `${center - left}px`);
            box.style.setProperty('--available', `${flip ? below : above}px`);
        };
        position();
        window.addEventListener('resize', position);
        return () => window.removeEventListener('resize', position);
    }, [open]);

    return <>
        <button ref={trigger} type="button" className={styles.trigger} aria-label={label}
            aria-haspopup="dialog" aria-expanded={open} popovertarget={id}>
            <UsageRing fill={fill} />
        </button>
        <div ref={hint} id={id} role="dialog" aria-label="Контекст и лимиты" className={styles.hint}
            popover="auto" onToggle={event => setOpen(event.currentTarget.matches(':popover-open'))}>
            {open && <ContextDetails />}
        </div>
    </>;
}
