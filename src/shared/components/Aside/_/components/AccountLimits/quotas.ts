import type { ProviderUsage, UsageWindow } from '@/shared/services/omp';
import { percent, resetAt, resetTime } from '@/shared/utils/usage';

// OMP reports usage, not the available quota. An absent window is not a full account.
export function averageLeft(accounts: Pick<Account, 'five' | 'week'>[], period: 'fiveHour' | 'sevenDay') {
    let total = 0;
    let count = 0;
    for (const account of accounts) {
        const quota = account[period === 'fiveHour' ? 'five' : 'week'];
        if (!quota) continue;
        total += quota.left;
        count++;
    }
    return count ? percent(total / count) : null;
}

export type Quota = { left: number; reset: number | null; title: string } | null;

function quota(window: UsageWindow | undefined, generatedAt: number): Quota {
    if (!window) return null;
    const reset = resetAt(window, generatedAt);
    return {
        left: percent(100 - window.percent), reset,
        title: reset === null ? 'Время сброса неизвестно' : `Сброс: ${resetTime.format(reset)}`,
    };
}
export type Account = {
    key: string;
    number: number;
    name: string;
    plan: string;
    provider: string;
    five: Quota;
    week: Quota;
    rank: number;
};
export type AccountHistoryEntry = Pick<Account, 'key' | 'number' | 'name' | 'plan' | 'provider'>;

function accountKey(provider: string, label: string | undefined, plan: string, index: number) {
    const identity = label?.trim().toLowerCase() || `${plan.toLowerCase()}:${index}`;
    return `${provider.toLowerCase()}:${identity}`;
}

export function rememberAccounts(history: AccountHistoryEntry[], accounts: Account[]) {
    let next = history;
    for (const account of accounts) {
        const entry: AccountHistoryEntry = {
            key: account.key, number: account.number, name: account.name, plan: account.plan, provider: account.provider,
        };
        const index = next.findIndex(item => item.key === entry.key);
        if (index < 0) {
            next = [...next, entry];
        } else {
            const previous = next[index];
            if (previous.number !== entry.number || previous.name !== entry.name
                || previous.plan !== entry.plan || previous.provider !== entry.provider) {
                next = next.slice();
                next[index] = entry;
            }
        }
    }
    return next;
}

export function sortedAccounts({ reports, generatedAt }: ProviderUsage) {
    return reports.map((report, index) => {
        const five = quota(report.fiveHour, generatedAt);
        const week = quota(report.sevenDay, generatedAt);
        const plan = report.bucket || report.plan || report.provider;
        return {
            key: accountKey(report.provider, report.accountLabel, plan, index),
            number: index + 1,
            name: report.accountLabel?.trim() || `Аккаунт ${index + 1}`,
            plan,
            provider: report.provider,
            five, week,
            // An exhausted weekly allowance also prevents using the short window.
            rank: week?.left === 0 ? 0 : five?.left ?? week?.left ?? -1,
        };
    }).sort((a, b) => b.rank - a.rank || (b.week?.left ?? -1) - (a.week?.left ?? -1));
}

const two = (n: number) => String(n).padStart(2, '0');

export function countdown(reset: number, now: number) {
    const seconds = Math.max(0, Math.ceil((reset - now) / 1000));
    const days = Math.floor(seconds / 86400);
    const clock = `${two(Math.floor(seconds / 3600) % 24)}:${two(Math.floor(seconds / 60) % 60)}`;
    return days ? `${days} д ${clock}` : `${clock}:${two(seconds % 60)}`;
}
