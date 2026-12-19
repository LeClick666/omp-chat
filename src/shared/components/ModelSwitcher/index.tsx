import { useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Skeleton } from '@/shared/components/Skeleton';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { IconClose } from '@/shared/icons/IconClose';
import { IconSearch } from '@/shared/icons/IconSearch';
import { IconSuccess } from '@/shared/icons/IconSuccess';
import { IconAI } from '@/shared/icons/providers/IconAI';
import marks from '@/shared/icons/providers/brands.svg';
import type { ModelOption } from '@/shared/services/omp';
import { modelLoading } from '@/shared/store/chat.store';
import { useChatPanelStore } from '@/shared/store/chatContext';
import { modelGroups, searchModels, type ModelGroup } from './catalog';
import { providerInfo } from './providers';
import styles from './ModelSwitcher.module.scss';

function ProviderIcon({ provider }: { provider: ModelGroup['provider'] }) {
    if (!provider.mark) {
        return <span aria-hidden="true" className={styles.monogram}>{provider.name.slice(0, 2).toUpperCase()}</span>;
    }
    return <svg width="20" height="20" aria-hidden="true">
        <use href={`${marks}#${provider.mark}`} />
    </svg>;
}

type Selection = { active?: ModelOption; choose: (model: ModelOption) => void };

function ProviderSection({ group, open, toggle, active, choose }: Selection & {
    group: ModelGroup; open: boolean; toggle?: () => void;
}) {
    const { provider, models } = group;
    return <section aria-label={provider.name}>
        <button type="button" className={styles.provider} aria-expanded={open} title={provider.id}
            disabled={!toggle} onClick={toggle}>
            <ProviderIcon provider={provider} />
            <strong>{provider.name}</strong>
            <small>{models.length}</small>
            {toggle && <IconChevronDown />}
        </button>
        {open && models.map(({ model }) => (
            <button type="button" key={model.id} className={styles.option} aria-pressed={model === active}
                title={`${provider.id}/${model.id}`} onClick={() => choose(model)}>
                <span>{model.name || model.id}</span>
                {model === active && <IconSuccess />}
            </button>
        ))}
    </section>;
}

function ModelMenu({ options, active, choose }: Selection & { options: ModelOption[] }) {
    const search = useRef<HTMLInputElement>(null);
    const list = useRef<HTMLDivElement>(null);
    const [query, setQuery] = useState('');
    const groups = useMemo(() => modelGroups(options, active?.provider), [options, active?.provider]);
    const results = useMemo(() => searchModels(groups, query), [groups, query]);
    const searching = results !== groups;
    const [expanded, setExpanded] = useState(() => new Set([groups[0].provider.id]));
    const toggle = (id: string) => {
        const next = new Set(expanded);
        if (!next.delete(id)) next.add(id);
        setExpanded(next);
    };

    useLayoutEffect(() => {
        search.current!.focus({ preventScroll: true });
    }, []);

    const filter = (text: string) => {
        setQuery(text);
        list.current!.scrollTop = 0;
    };

    return <div className={styles.menu} onKeyDown={event => {
        if (event.isComposing) return;
        const rows = list.current!;
        if (event.key === 'Enter' && event.target === search.current) {
            event.preventDefault();
            rows.querySelector<HTMLButtonElement>(searching ? '[aria-pressed]' : '[aria-pressed="true"]')?.click();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const buttons = rows.querySelectorAll<HTMLButtonElement>('button:enabled');
            const index = Array.prototype.indexOf.call(buttons, event.target);
            const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? buttons.length - 1 : index - 1;
            (buttons[next] ?? search.current)?.focus();
        }
    }}>
        <div className={styles.search}>
            <IconSearch />
            <input ref={search} role="searchbox" inputMode="search" autoComplete="off" spellcheck={false}
                aria-label="Поиск моделей и провайдеров" placeholder="Поиск модели или провайдера"
                value={query} onInput={event => filter(event.currentTarget.value)} />
            {query && <button type="button" aria-label="Очистить поиск" onClick={() => {
                filter('');
                search.current!.focus();
            }}><IconClose size={16} fill="currentColor" /></button>}
        </div>
        <div ref={list} className={styles.list}>
            {results.map(group => <ProviderSection key={group.provider.id} group={group}
                open={searching || expanded.has(group.provider.id)}
                toggle={searching ? undefined : () => toggle(group.provider.id)} active={active} choose={choose} />)}
            {!results.length && <p role="status">Модели не найдены</p>}
        </div>
    </div>;
}

export function ModelSwitcher({ compact = false }: { compact?: boolean } = {}) {
    const models = useChatPanelStore(s => s.models);
    const error = useChatPanelStore(s => s.modelError);
    const reload = useChatPanelStore(s => s.loadModels);
    const selected = useChatPanelStore(s => s.next?.model ?? s.model) ?? models?.defaultModel;
    const deferred = useChatPanelStore(s => !!s.next?.model);
    const loading = useChatPanelStore(modelLoading);
    const disabled = useChatPanelStore(s => s.pending || s.loading || !!s.connectionError);
    const changeModel = useChatPanelStore(s => s.changeModel);
    const id = useId();
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        if (!open) return;
        const box = panel.current;
        if (!box || disabled) {
            box?.hidePopover();
            setOpen(false);
            return;
        }
        const position = () => {
            const rect = trigger.current!.getBoundingClientRect();
            const height = visualViewport?.height ?? innerHeight;
            const below = height - rect.bottom - 12;
            const above = rect.top - 12;
            const flipped = below < 260 && above > below;
            box.style.setProperty('--button-left', `${rect.left}px`);
            box.toggleAttribute('data-flipped', flipped);
            if (flipped) {
                box.style.top = 'auto';
                box.style.bottom = `${height - rect.top + 6}px`;
                box.style.setProperty('--available', `${Math.max(120, above)}px`);
            } else {
                box.style.bottom = 'auto';
                box.style.top = `${rect.bottom + 6}px`;
                box.style.setProperty('--available', `${Math.max(120, below)}px`);
            }
        };
        position();
        box.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
        // A sidebar transition moves the button without resizing it. Keep the
        // fallback measurement current in browsers without anchor positioning.
        const afterMove = (event: TransitionEvent) => {
            if (event.propertyName === 'transform' && event.target instanceof Element &&
                event.target.contains(trigger.current)) position();
        };
        document.addEventListener('transitionend', afterMove);
        document.addEventListener('transitioncancel', afterMove);
        window.addEventListener('resize', position);
        visualViewport?.addEventListener('resize', position);
        return () => {
            document.removeEventListener('transitionend', afterMove);
            document.removeEventListener('transitioncancel', afterMove);
            window.removeEventListener('resize', position);
            visualViewport?.removeEventListener('resize', position);
        };
    }, [open, disabled, models]);

    if (loading) {
        return <div className={`${styles.trigger} ${compact ? styles.compact : ''}`} role="status" aria-label="Загрузка модели">
            <Skeleton width={20} height={20} radius={6} /><Skeleton width={124} />
        </div>;
    }
    if (!models?.modelList.length) {
        return <button className={`${styles.trigger} ${compact ? styles.compact : ''}`} title={error ?? undefined} onClick={reload}>
            {error ? 'Повторить загрузку моделей' : 'Нет моделей OMP'}
        </button>;
    }
    const active = models.modelList.find(m => m.id === selected?.modelId && m.provider === selected.provider);
    const provider = selected && providerInfo(selected.provider);
    const choose = (model: ModelOption) => {
        panel.current!.hidePopover();
        trigger.current!.focus({ preventScroll: true });
        if (model !== active && !disabled) void changeModel({ provider: model.provider, modelId: model.id });
    };
    return <>
            <button type="button" ref={trigger} className={`${styles.trigger} ${compact ? styles.compact : ''}`} popovertarget={id}
            aria-expanded={open} aria-haspopup="dialog" disabled={disabled}
            title={deferred ? `${provider?.name} · Со следующего запроса` : provider?.name}
            aria-description={deferred ? 'Со следующего запроса' : undefined}
            onKeyDown={event => {
                if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                    event.preventDefault();
                    panel.current!.showPopover();
                }
            }}>
            {provider ? <ProviderIcon provider={provider} /> : <IconAI />}
            <span className={styles.name}>{active?.name || selected?.modelId || 'Модель OMP'}</span>
            {deferred && <i className={styles.deferred} aria-hidden="true" />}
            <IconChevronDown />
        </button>
        <div ref={panel} id={id} role="dialog" aria-label="Выбор модели" className={styles.panel}
            data-swipe-ignore="true" popover="auto" onToggle={event => setOpen(event.currentTarget.matches(':popover-open'))}>
            {open && <ModelMenu options={models.modelList} active={active} choose={choose} />}
        </div>
    </>;
}
