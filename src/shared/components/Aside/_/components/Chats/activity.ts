const minute = 60_000;
const hour = 60 * minute;
const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short' });

export function activityLabel(timestamp: number, now: number) {
    const age = Math.max(0, now - timestamp);
    if (age >= 72 * hour) return { text: date.format(timestamp), next: null };

    const unit = age < minute ? 1000 : age < hour ? minute : hour;
    const suffix = unit === 1000 ? 'с' : unit === minute ? 'мин' : 'ч';
    const value = Math.floor(age / unit);
    return {
        text: value ? `${value} ${suffix}` : 'сейчас',
        next: timestamp + (value + 1) * unit,
    };
}
