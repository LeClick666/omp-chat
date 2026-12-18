import { IconClose } from '@/shared/icons/IconClose';
import { IconTelegram } from '@/shared/icons/brands/IconTelegram';
import styles from './FreeSubscription.module.scss';
import { useEffect } from 'preact/hooks';


export const FreeSubscription = () => {
    useEffect(() => {
       
    }, []);
    return (
        <div className={styles.freeSubscription}>
            <button className={styles.closeButton} onClick={() => {
                console.log('close');
            }}>
                <IconClose />
            </button>
            <div className={styles.textContainer}>
                <h3>Бесплатная подписка</h3>
                <p>Подпишись на наш Telegram и получи доступ бесплатно. Новости и тренды ИИ — в одном месте.</p>
            </div>
            <button className={styles.telegramButton}><IconTelegram /> Перейти в канал</button>
        </div>
    );
};