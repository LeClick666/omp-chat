import styles from './Loader.module.scss';
import { IconLoader } from '@/shared/icons/IconLoader';

export function Loader({ color = '#fff' }: { color?: string }) {
	return (
		<div className={styles.loader}><IconLoader color={color} /></div>
	);
}