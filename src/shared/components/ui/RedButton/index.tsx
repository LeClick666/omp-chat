import styles from './RedButton.module.scss';

export function RedButton({ children, onClick }: { children: React.ReactNode, onClick: () => void }) {
    return (
        <button className={styles.redButton} onClick={onClick}>
            {children}
        </button>
    );
}