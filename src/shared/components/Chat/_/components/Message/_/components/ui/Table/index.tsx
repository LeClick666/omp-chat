import styles from './Table.module.scss';

export const Table = ({ children, ...props }: any) => (
    <div className={styles.tableWrapper} data-scroll-block="true">
        <table className={styles.markdownTable} {...props}>{children}</table>
    </div>
);

export const Th = ({ children, ...props }: any) => (
    <th className={styles.markdownTh} {...props}>{children}</th>
);

export const Td = ({ children, ...props }: any) => (
    <td className={styles.markdownTd} {...props}>{children}</td>
);

