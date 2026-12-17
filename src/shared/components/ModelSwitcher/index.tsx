import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { IconAI } from '@/shared/icons/providers/IconAI';
import { IconChatGPT } from '@/shared/icons/providers/IconChatGPT';
import { useChatStore } from '@/shared/store/chat.store';
import { Dropdown } from '@/shared/components/Dropdown';
import styles from './ModelSwitcher.module.scss';

export function ModelSwitcher() {
    const models = useChatStore(s => s.models);
    const error = useChatStore(s => s.modelError);
    const reload = useChatStore(s => s.loadModels);
    const selected = useChatStore(s => s.model) ?? models?.defaultModel;
    const disabled = useChatStore(s => s.running || s.pending || s.loading || !!s.connectionError);
    const changeModel = useChatStore(s => s.changeModel);
    if (!models?.modelList.length) {
        return <button className={styles.trigger} title={error ?? undefined} onClick={reload}>
            {error ? 'Повторить загрузку моделей' : models ? 'Нет моделей OMP' : 'Загружаю модели…'}
        </button>;
    }
    const active = models.modelList.find(m => m.id === selected?.modelId && m.provider === selected.provider);
    const items = models.modelList.map(model => ({
        id: `${model.provider}:${model.id}`,
        children: <span title={model.provider}>{model.name}</span>,
        rightIcon: model === active ? '✓' : undefined,
        onSelect: () => changeModel({ provider: model.provider, modelId: model.id }),
    }));
    return (
        <Dropdown items={items} trigger={({ isOpen, toggle, ref }) => (
            <button ref={ref} className={`${styles.trigger} ${isOpen ? styles.active : ''}`}
                aria-expanded={isOpen} disabled={disabled} onClick={toggle} title={selected?.provider}>
                {selected?.provider.startsWith('openai') ? <IconChatGPT /> : <IconAI />}
                <span>{active?.name || selected?.modelId || 'Модель OMP'}</span>
                <div className={styles.chevron}><IconChevronDown /></div>
            </button>
        )} />
    );
}
