import type { ProviderUsage, UsageWindow } from '@/shared/services/omp';
import { accountLabel, percent, resetAt, resetTime } from '@/shared/utils/usage';

// OMP reports usage, not the available quota. An absent window is not a full account.
export function averageLeft(data: ProviderUsage | null, period: 'fiveHour' | 'sevenDay') {
    if (!data) return null;
    let total = 0;
    let count = 0;
    for (const report of data.reports) {
        const window = report[period];
        if (!window) continue;
        total += 100 - window.percent;
        count++;
    }
    return count ? percent(total / count) : null;
}

function quota(window: UsageWindow | undefined, generatedAt: number) {
    if (!window) return null;
    const reset = resetAt(window, generatedAt);
    return {
        left: percent(100 - window.percent), reset,
        title: reset === null ? 'Время сброса неизвестно' : `Сброс: ${resetTime.format(reset)}`,
    };
}

export type Quota = ReturnType<typeof quota>;

export function sortedAccounts({ reports, generatedAt }: ProviderUsage) {
    return reports.map((report, index) => {
        const five = quota(report.fiveHour, generatedAt);
        const week = quota(report.sevenDay, generatedAt);
        return {
            number: index + 1,
            name: accountLabel(report.accountLabel) || `Аккаунт ${index + 1}`,
            plan: report.bucket || report.plan || report.provider,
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
