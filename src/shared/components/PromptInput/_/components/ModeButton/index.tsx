import styles from './ModeButton.module.scss';

interface ModeButtonProps {
	mode: 'web_search' | 'image_generation' | 'video';
	activeMode: string | null;
	toggleMode: (mode: 'web_search' | 'image_generation' | 'video') => void;
	buttonWidth: number;
	textWidth: number;
	icon: React.ReactNode;
	text: string;
}

export const ModeButton = ({ 
	mode, 
	activeMode, 
	toggleMode, 
	buttonWidth, 
	textWidth, 
	icon, 
	text 
}: ModeButtonProps) => {
	const isActive = activeMode === mode;
	
	return (
		<button 
			className={`${styles.button} ${isActive ? styles.active : ''}`}
			onClick={() => toggleMode(mode)}
			style={{ width: isActive ? `${buttonWidth}px` : '34px' }}
			aria-label={text}
		>
			{icon}
			<span 
				className={isActive ? styles.textExpanded : styles.textCollapsed}
				style={{ maxWidth: isActive ? `${textWidth}px` : '0' }}
			>
				{text}
			</span>
		</button>
	);
};

