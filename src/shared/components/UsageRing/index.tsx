import { quotaFill, usageColor } from '@/shared/utils/usage';

export function UsageRing({ fill, remaining = false, size = 18 }: {
    fill: number | null; remaining?: boolean; size?: number;
}) {
    const isQuota = remaining && fill !== null;
    const used = isQuota ? 100 - fill : fill;
    const arc = isQuota ? quotaFill(fill) : fill ?? 0;
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={usageColor(used)} stroke-width="3.8" aria-hidden="true">
            <circle cx="12" cy="12" r="10" stroke-opacity=".35" />
            <circle cx="12" cy="12" r="10" pathLength="100" stroke-dasharray={`${arc} 100`}
                transform="rotate(-90 12 12)" />
        </svg>
    );
}
