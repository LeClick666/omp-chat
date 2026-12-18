import { useEffect, useState } from 'preact/hooks';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { IconBytedance } from '@/shared/icons/providers/IconBytedance';
import { Dropdown, DropdownItem } from '@/shared/components/Dropdown';
import { IconAI } from '@/shared/icons/providers/IconAI';
import { IconChatGPT } from '@/shared/icons/providers/IconChatGPT';
import { ModelsService } from '@/shared/services/modelsService';
import { ModelInfo } from '@/shared/types/models';
import styles from './MiniDropdownImage.module.scss';

interface MiniDropdownImageProps {
	onModelChange: (modelId: string) => void;
}

export const MiniDropdownImage = ({ onModelChange }: MiniDropdownImageProps) => {
	const [selectedModelId, setSelectedModelId] = useState<string>('auto');
	const [models, setModels] = useState<ModelInfo[]>([]);

	useEffect(() => {
		const fetchModels = async () => {
			try {
				const fetchedModels = await ModelsService.getImageModels();
				setModels(fetchedModels);
			} catch (err) {
				console.error('Failed to fetch image models:', err);
			}
		};

		fetchModels();
	}, []);

	// Notify parent of initial value
	useEffect(() => {
		onModelChange(selectedModelId);
	}, []);

	const getProviderIcon = (provider: string, size?: number) => {
		const iconProps = size ? { size } : {};
		switch (provider.toLowerCase()) {
			case 'chatgpt':
				return <IconChatGPT {...iconProps} />;
			case 'bytedance':
				return <IconBytedance {...iconProps} />;
			default:
				return <IconAI {...iconProps} />;
		}
	};

	const items: DropdownItem[] = [];

	// Add 'auto' first
	items.push(
		{
			id: 'auto',
			icon: <IconAI />,
			children: 'Авто',
			onSelect: () => {
				setSelectedModelId('auto');
				onModelChange('auto');
			},
		},
		{ id: 'sep1', children: '', separator: true }
	);

	// Add models from API
	models.forEach(model => {
		items.push({
			id: model.id,
			icon: getProviderIcon(model.provider),
			children: model.name,
			onSelect: () => {
				setSelectedModelId(model.id);
				onModelChange(model.id);
			},
		});
	});

	const getActive = (modelId: string) => {
		if (modelId === 'auto') {
			return { icon: <IconAI size={16} />, text: 'Авто' };
		}
		
		const model = models.find(m => m.id === modelId);
		if (model) {
			return { 
				icon: getProviderIcon(model.provider, 16),
				text: model.name 
			};
		}
		
		return { icon: <IconAI size={16} />, text: 'Авто' };
	};

	const active = getActive(selectedModelId);

	return (
		<Dropdown
			placement='top-left'
			items={items}
			trigger={({ isOpen, toggle, ref }) => (
				<button
					ref={ref}
					className={`${styles.miniDropdownTrigger} ${isOpen ? styles.active : ''}`}
					aria-expanded={isOpen}
					onClick={toggle}
				>
					<div className={styles.miniDropdownTargetLeft}>
						{active.icon}
						{active.text}
					</div>
					<div className={styles.chevron}>
						<IconChevronDown />
					</div>
				</button>
			)}
		/>
	);
};

