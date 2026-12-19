import { memo } from 'preact/compat';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Skeleton } from '@/shared/components/Skeleton';
import { IconSuccess } from '@/shared/icons/IconSuccess';
import { modelLoading } from '@/shared/store/chat.store';
import { useChatPanelStore } from '@/shared/store/chatContext';
import styles from './ThinkingSlider.module.scss';

const levels: Record<string, string> = {
    off: 'Без рассуждений', auto: 'Авто', minimal: 'Минимум', low: 'Низкий', medium: 'Средний', high: 'Высокий',
    xhigh: 'Очень высокий', max: 'Максимум', persistent: 'Постоянный',
};
const label = 'Уровень рассуждений';

function EffortIcon() {
    return <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.55" fill="none"
        aria-hidden="true">
        <ellipse cx="12" cy="12" rx="10.5" ry="4.5" />
        <ellipse cx="12" cy="12" rx="10.5" ry="4.5" transform="rotate(60 12 12)" />
        <ellipse cx="12" cy="12" rx="10.5" ry="4.5" transform="rotate(120 12 12)" />
        <circle cx="12" cy="12" r="1.5" stroke="none" fill="currentColor" />
    </svg>;
}

function Effort({ options }: { options: string[] }) {
    const level = useChatPanelStore(s => s.next?.thinkingLevel ?? s.thinkingLevel);
    const deferred = useChatPanelStore(s => s.next?.thinkingLevel !== undefined && s.next.thinkingLevel !== s.thinkingLevel);
    const disabled = useChatPanelStore(s => s.pending || !!s.connectionError);
    const change = useChatPanelStore(s => s.changeThinking);
    const [preview, setPreview] = useState<number | null>(null);
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const hint = useRef<HTMLDivElement>(null);
    const id = useId();
    const sliderOptions = options.filter(option => option !== 'persistent');
    const persistentOption = options.includes('persistent') ? 'persistent' : undefined;
    const selected = sliderOptions.indexOf(level);
    const persistentSelected = level === persistentOption;
    const last = sliderOptions.length - 1;
    const markerOptions = sliderOptions.slice(1, -1);
    // OMP doesn't report the default effort before the first prompt. Keep the handle neutral until chosen.
    const rest = selected < 0 ? (persistentSelected ? last : Math.floor(last / 2)) : selected;
    const index = preview ?? rest;
    const neutral = preview === null && selected < 0 && !persistentSelected && last > 0;
    const value = neutral ? level : persistentSelected && preview === null ? 'persistent' : sliderOptions[index];
    const current = levels[value] || value || 'По умолчанию';
    const peak = value === 'max' || (value === sliderOptions[last] && value !== 'off' && value !== 'auto');
    const title = `${label}: ${current}${deferred ? ' · Со следующего запроса' : ''}`;

    useLayoutEffect(() => {
        if (!open) return;
        const button = trigger.current;
        const box = hint.current;
        if (!button || !box) return;

        const position = () => {
            const rect = button.getBoundingClientRect();
            const width = Math.min(box.offsetWidth, innerWidth - 24);
            const center = rect.left + rect.width / 2;
            const left = Math.max(12, Math.min(center - width / 2, innerWidth - width - 12));
            const above = rect.top - 22;
            const below = innerHeight - rect.bottom - 22;
            const flip = above < 350 && below > above;
            const available = Math.max(0, flip ? below : above);
            box.toggleAttribute('data-below', flip);
            box.style.left = `${left}px`;
            box.style.top = flip ? `${rect.bottom + 10}px` : 'auto';
            box.style.bottom = flip ? 'auto' : `${innerHeight - rect.top + 10}px`;
            box.style.setProperty('--tip', `${center - left}px`);
            box.style.setProperty('--available', `${available}px`);
        };

        position();
        const observer = new ResizeObserver(position);
        observer.observe(box);
        window.addEventListener('resize', position);
        window.addEventListener('scroll', position, true);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', position);
            window.removeEventListener('scroll', position, true);
        };
    }, [open]);

    async function commit(step: number) {
        if (disabled) return;
        const choice = sliderOptions[step];
        if (!choice) return;
        if (step !== selected) {
            setPreview(step);
            await change(choice);
        }
        setPreview(null);
    }

    async function commitPersistent() {
        if (disabled || !persistentOption || persistentSelected) return;
        await change(persistentOption);
    }

    const caption = <span className={styles.caption} title={title} aria-hidden="true">
        <EffortIcon />
        <span key={value}>{current}</span>
    </span>;

    if (!last && !persistentOption) return <button type="button" title={title} aria-label={title} className={styles.single}
        aria-pressed={selected === 0} disabled={disabled || selected === 0} onClick={() => void commit(0)}>{caption}</button>;

    return <>
        <button ref={trigger} type="button" className={styles.trigger} data-peak={peak} title={title}
            aria-label={title} aria-haspopup="dialog" aria-expanded={open} popovertarget={id}>
            {caption}
        </button>
        <div ref={hint} id={id} role="dialog" aria-label={label} className={styles.hint}
            popover="auto" onToggle={event => setOpen(event.currentTarget.matches(':popover-open'))}>
            {open && <div className={styles.panel}>
                <div className={styles.panelHeader}>
                    <strong>{label}</strong>
                    <span>{current}</span>
                </div>
                {last > 0 && <div className={styles.slider} data-peak={peak} data-max={value === 'max' ? 'true' : undefined}
                    data-neutral={neutral}>
                    {caption}
                    <div className={styles.control} style={{ '--position': `${100 * index / last}%` }}>
                        <div className={styles.track} aria-hidden="true">
                            <div className={styles.fill} />
                            {markerOptions.map((option, i) => {
                                const step = i + 1;
                                return <i key={option} style={{ '--position': `${100 * step / last}%` }}
                                    data-filled={!neutral && step <= index} />;
                            })}
                            <span className={styles.thumb} />
                        </div>
                        {/* Preact compat maps onChange to input. Capture the native change on release, not every notch. */}
                        <input type="range" min={0} max={last} step={1} value={index}
                            disabled={disabled && preview === null} aria-disabled={disabled}
                            aria-label={label} aria-valuetext={current}
                            aria-description={deferred ? 'Со следующего запроса' : undefined}
                            onInput={event => {
                                // Preserve keyboard focus while the previous choice is being saved.
                                if (disabled) {
                                    event.currentTarget.valueAsNumber = index;
                                    return;
                                }
                                const step = event.currentTarget.valueAsNumber;
                                setPreview(step === selected ? null : step);
                            }}
                            onChangeCapture={event => void commit(event.currentTarget.valueAsNumber)}
                            onClick={event => {
                                // A click directly on the neutral handle doesn't fire a native change.
                                if (selected < 0 && event.currentTarget.valueAsNumber === rest) void commit(rest);
                            }}
                            onPointerCancel={() => setPreview(null)} />
                    </div>
                </div>}
                {persistentOption && <button type="button" className={styles.persistent}
                    aria-pressed={persistentSelected} aria-label="Постоянный" disabled={disabled}
                    onClick={() => void commitPersistent()}>
                    <span>Постоянный</span>
                    {persistentSelected && <IconSuccess />}
                </button>}
            </div>}
        </div>
    </>;
}

export const ThinkingSlider = memo(function ThinkingSlider() {
    const models = useChatPanelStore(s => s.models);
    const model = useChatPanelStore(s => s.next?.model ?? s.model) ?? models?.defaultModel;
    const loading = useChatPanelStore(modelLoading);
    if (loading) return <div className={styles.loading} role="status" aria-label="Загрузка уровня рассуждений">
        <Skeleton width={20} height={20} /><Skeleton width={90} height={10} />
    </div>;
    const option = models?.modelList.find(m => m.id === model?.modelId && m.provider === model.provider);
    if (!option?.thinkingLevels.length) return null;
    return <Effort key={`${option.provider}:${option.id}`} options={option.thinkingLevels} />;
});
