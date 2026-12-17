import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { UsageRing } from '@/shared/components/UsageRing';
import { Skeleton } from '@/shared/components/Skeleton';
import { useProviderUsage } from '@/shared/hooks/useProviderUsage';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { IconClose } from '@/shared/icons/IconClose';
import type { ProviderUsage } from '@/shared/services/omp';
import { quotaFill, usageColor } from '@/shared/utils/usage';
import { averageLeft, countdown, sortedAccounts, type Quota } from './quotas';
import styles from './AccountLimits.module.scss';

const display = (left: number | null) => left === null ? '—' : `${left}%`;

function Summary({ label, left, busy }: { label: string; left: number | null; busy: boolean }) {
    return <span className={styles.stat}>
        {busy ? <Skeleton width={26} height={26} /> : <UsageRing fill={left} remaining size={26} />}
        <span><small>{label}</small><strong>{busy ? <Skeleton width={32} height={11} /> : display(left)}</strong></span>
    </span>;
}

function AccountRows() {
    return <ol className={styles.list} aria-label="Загрузка лимитов" aria-busy="true">
        {[46, 60, 39].map(width => <li key={width}>
            <div className={styles.account}>
                <Skeleton width={23} height={23} /><Skeleton width={`${width}%`} />
            </div>
            {['5 ч', '7 дн.'].map(period => <div key={period} className={styles.limit}>
                <span>{period}</span><Skeleton height={4} /><Skeleton height={9} /><Skeleton height={9} />
            </div>)}
        </li>)}
    </ol>;
}

function Limit({ label, quota, now }: { label: string; quota: Quota; now: number }) {
    return <div className={styles.limit}>
        <span>{label}</span>
        <span className={styles.track} aria-hidden="true">
            {quota && <span style={{ width: `${quotaFill(quota.left)}%`, background: usageColor(100 - quota.left) }} />}
        </span>
        <b>{display(quota?.left ?? null)}</b>
        <span title={quota?.title}>{quota?.reset != null ? countdown(quota.reset, now) : '—'}</span>
    </div>;
}

function Accounts({ data }: { data: ProviderUsage }) {
    const accounts = useMemo(() => sortedAccounts(data), [data]);
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!accounts.some(({ five, week }) => five?.reset != null || week?.reset != null)) return;
        const tick = () => { if (!document.hidden) setNow(Date.now()); };
        const timer = window.setInterval(tick, 1000);
        document.addEventListener('visibilitychange', tick);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', tick);
        };
    }, [accounts]);

    return <>
        <div className={styles.columns}>
            <span title="По убыванию остатка за 5 часов, затем за 7 дней">Остаток квоты ↓</span>
            <span>Сброс через</span>
        </div>
        <ol className={styles.list} aria-label="Аккаунты по остатку квоты" tabIndex={0}>
            {accounts.map(account => (
                <li key={account.number}>
                    <div className={styles.account}>
                        <span className={styles.number} title={`Аккаунт ${account.number}`}>{account.number}</span>
                        <strong title={account.name}>{account.name}</strong>
                        <span className={styles.plan} title={account.provider}>{account.plan}</span>
                    </div>
                    <Limit label="5 ч" quota={account.five} now={now} />
                    <Limit label="7 дн." quota={account.week} now={now} />
                </li>
            ))}
        </ol>
    </>;
}

export function AccountLimits() {
    const { data, loading, failed, refresh } = useProviderUsage();
    const busy = !data && !failed;
    const five = averageLeft(data, 'fiveHour');
    const week = averageLeft(data, 'sevenDay');
    const id = useId();
    const trigger = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);

    useLayoutEffect(() => {
        if (!open) return;
        const position = () => {
            const top = trigger.current!.getBoundingClientRect().top;
            panel.current!.style.setProperty('--bottom', `${innerHeight - top + 10}px`);
        };
        position();
        window.addEventListener('resize', position);
        return () => window.removeEventListener('resize', position);
    }, [open]);

    return <>
        <button ref={trigger} className={styles.summary} type="button" popovertarget={id}
            aria-haspopup="dialog" aria-expanded={open} title="Средний остаток квот по всем аккаунтам"
            aria-busy={busy} aria-label={busy ? 'Лимиты аккаунтов · загрузка'
                : `Лимиты аккаунтов · осталось в среднем за 5 часов: ${display(five)}, за 7 дней: ${display(week)}`}>
            <Summary label="5 часов" left={five} busy={busy} />
            <Summary label="7 дней" left={week} busy={busy} />
            <IconChevronDown />
        </button>
        <div ref={panel} id={id} role="dialog" aria-label="Лимиты аккаунтов" className={styles.panel}
            data-swipe-ignore="true" popover="auto" onToggle={event => setOpen(event.currentTarget.matches(':popover-open'))}>
            {open && <>
                <header>
                    <h2>Лимиты аккаунтов</h2>
                    {data && <span className={styles.count}>{data.reports.length}</span>}
                    <button type="button" aria-label="Обновить лимиты" title="Обновить лимиты" disabled={loading}
                        onClick={() => void refresh(true)}>
                        <svg viewBox="0 0 24 24" width="17" height="17" stroke="currentColor" stroke-width="1.8"
                            stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">
                            <path d="M20 11a8 8 0 1 0-2 6.4M20 5v6h-6" />
                        </svg>
                    </button>
                    <button type="button" aria-label="Закрыть лимиты" popovertarget={id} popovertargetaction="hide">
                        <IconClose size={17} fill="currentColor" />
                    </button>
                </header>
                {failed && <p role="alert">Не удалось обновить лимиты.</p>}
                {busy ? <AccountRows /> : data?.reports.length ? <Accounts data={data} /> : !failed &&
                    <p role="status">OMP не передал данные о лимитах.</p>}
            </>}
        </div>
    </>;
}
