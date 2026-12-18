import { getPricingForTab } from "../../utils";
import type { Tariff, TabType } from '../../types';
import { IconMessages } from '@/shared/icons/IconMessages';
import styles from './TariffCard.module.scss';
import { Loader } from '@/shared/components/ui/Loader';

interface TariffCardProps {
    tariff: Tariff;
    activeTab: TabType;
    currentPlanId?: string;
    onPurchase: (planPricingId: string | undefined) => void;
    purchasingPlanId: string | null;
}

export const TariffCard = ({ tariff, activeTab, currentPlanId, onPurchase, purchasingPlanId }: TariffCardProps) => {
    const isCurrentPlan = currentPlanId && tariff.id === currentPlanId;
    const pricing = getPricingForTab(tariff, activeTab);
    const isPurchasing = purchasingPlanId === pricing.id;
    const isAnyPurchasing = purchasingPlanId !== null;

    const handlePurchaseClick = () => {
        if (isCurrentPlan || tariff.is_disabled || isAnyPurchasing) return;
        onPurchase(pricing.id);
    };

    // Определяем цвет лоадера = цвет текста в кнопке
    // Обычная кнопка: color = var(--background-color)
    // Pro кнопка: color = #0f0f0f
    const getLoaderColor = () => {
        if (tariff.className === 'pro') {
            return '#0f0f0f';
        }
        // var(--background-color) - это цвет текста в обычной кнопке
        return 'var(--background-color)';
    };

    // Генерируем текст для триального периода
    const getTrialNote = () => {
        if (!pricing.trialEnabled || !pricing.trialDays) return null;

        const days = pricing.trialDays;
        const dayWord = days === 1 ? 'день' : days < 5 ? 'дня' : 'дней';

        return `Пробный период – ${days} ${dayWord} за ${pricing.trialPrice}. Далее – автопродление ${pricing.fullPrice} ${pricing.period}, до отмены. Отключить автопродление можно в любой момент в настройках.`;
    };

    const trialNote = getTrialNote();

    return (
        <div className={`${styles.card} ${tariff.className ? styles[tariff.className] : ''} ${tariff.is_disabled ? styles.disabled : ''}`}>
            <div className={styles.cardInner}>
                <div className={styles.cardInnerHeader}>
                    {tariff.popular && <div className={styles.popular}>Популярный</div>}
                    <div className={styles.cardHeaderBlock}>
                        {tariff.title} {tariff.titleIcon && <tariff.titleIcon color={tariff.iconColor} />}
                    </div>
                    <div className={styles.cardPriceBlock}>
                        <div className={styles.priceTop}>
                            {pricing.price}
                            {!pricing.trialEnabled && <span>{pricing.period}</span>}
                        </div>
                        {(pricing.oldPrice || pricing.discount) && (
                            <div className={styles.priceBottom}>
                                {pricing.oldPrice && (
                                    <span className={styles.oldPrice}>{pricing.oldPrice}</span>
                                )}
                                {pricing.discount && (
                                    <span className={styles.discount}>{pricing.discount}</span>
                                )}
                            </div>
                        )}
                    </div>
                    <p>{tariff.description}</p>
                    <div className={styles.featuresBlock}>
                        <div className={styles.feature}>
                            <IconMessages color={tariff.iconColor} /> {tariff.requests}
                        </div>
                    </div>
                    <div className={styles.featuresBlock}>
                        {tariff.features.map((feature, index) => (
                            <div key={index} className={`${styles.feature} ${!feature.enabled ? styles.disabled : ''}`}>
                                <feature.icon color={tariff.iconColor} /> {feature.text}
                            </div>
                        ))}
                    </div>
                </div>

                {trialNote && (
                    <p className={styles.oneTimePaymentNote}>{trialNote}</p>
                )}

                <button 
                    className={`${styles.button} ${isCurrentPlan ? styles.currentPlan : ''}`} 
                    disabled={tariff.is_disabled || isCurrentPlan || isAnyPurchasing}
                    onClick={handlePurchaseClick}
                >
                    {isPurchasing ? (
                        <Loader color={getLoaderColor()} />
                    ) : (
                        isCurrentPlan ? 'Текущий план' : (tariff.is_disabled ? 'Недоступно сейчас' : tariff.buttonText)
                    )}
                </button>



          
            </div>
        </div>
    );
};