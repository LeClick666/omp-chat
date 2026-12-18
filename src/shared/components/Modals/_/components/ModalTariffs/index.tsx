import { useState, useEffect, useCallback } from 'preact/hooks';
import styles from './ModalTariffs.module.scss';
import { Dropdown } from '@/shared/components/Dropdown';
import { IconClose } from '@/shared/icons/IconClose';
import { IconChevronDown } from '@/shared/icons/IconChevronDown';
import { useModalStore, addModal } from '@/shared/store/modal.store';
import { useAuthStore } from '@/shared/store/auth.store';
import { API_BASE_URL } from '@/shared/config/api';
import { transformApiPlans } from './_/utils';
import { TariffCard } from './_/components/TariffCard';
import { ModalEmail } from '@/shared/components/Modals/_/components/ModalEmail';
import type { Tariff, TabType, ApiPlan } from './_/types';

const TABS = [
    { id: 'monthly' as TabType, label: 'Месяц' },
    { id: 'quarterly' as TabType, label: '3 месяца (-5%)' },
    { id: 'halfyearly' as TabType, label: '6 месяцев (-10%)' },
    { id: 'yearly' as TabType, label: 'Год (-15%)' },
];

export function ModalTariffs() {
    const closeTop = useModalStore((s) => s.closeTop);
    const user = useAuthStore((s) => s.user);
    const currentPlanId = user?.plan?.id;

    const [activeTab, setActiveTab] = useState<TabType>('monthly');
    const [tariffs, setTariffs] = useState<Tariff[]>([]);
    const [loading, setLoading] = useState(true);
    const [purchasingPlanId, setPurchasingPlanId] = useState<string | null>(null);

    useEffect(() => {
        const fetchTariffs = async () => {
            try {
                const res = await fetch(`${API_BASE_URL}/v1/plans?currency=RUB`, {
                    credentials: 'include',
                });
                const data: ApiPlan[] = await res.json();
                const transformedPlans = transformApiPlans(data);
                setTariffs(transformedPlans);
            } catch (error) {
                console.error('Failed to fetch tariffs:', error);
            } finally {
                setLoading(false);
            }
        };

        fetchTariffs();
    }, []);

    const handleTabChange = (tab: string) => {
        setActiveTab(tab as TabType);
    };

    const processPayment = useCallback(async (planPricingId: string) => {
        setPurchasingPlanId(planPricingId);

        try {
            const response = await fetch(`${API_BASE_URL}/v1/pay`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'include',
                body: JSON.stringify({ plan_pricing_id: planPricingId }),
            });

            const data = await response.json();

            if (!response.ok) {
                if (data.needEmail) {
                    setPurchasingPlanId(null);
                    addModal(
                        <ModalEmail onSuccess={() => processPayment(planPricingId)} />,
                        { dismissible: true }
                    );
                    return;
                }
                console.error('Payment failed:', data);
                alert(data.error || 'Ошибка при создании платежа');
                setPurchasingPlanId(null);
                return;
            }

            if (data.redirectUrl) {
                window.location.href = data.redirectUrl;
            } else {
                alert('Ошибка при создании платежа. Попробуйте позже.');
                setPurchasingPlanId(null);
            }
        } catch (error) {
            console.error('Payment request failed:', error);
            alert('Ошибка при создании платежа. Попробуйте позже.');
            setPurchasingPlanId(null);
        }
    }, []);

    const handlePurchase = async (planPricingId: string | undefined) => {
        if (!planPricingId) {
            console.error('Plan pricing ID is required');
            return;
        }
        await processPayment(planPricingId);
    };

    const activeTabLabel = TABS.find(tab => tab.id === activeTab)?.label || TABS[0].label;

    const dropdownItems = TABS.map(tab => ({
        id: tab.id,
        children: tab.label,
        onSelect: () => handleTabChange(tab.id),
    }));

    return (
	<div className={styles.modalTariffs}>
            <div className={styles.header}>
                <div className={styles.headerLeft}>
                    <h1>Тарифные планы</h1>
                    <Dropdown
                        items={dropdownItems}
                        trigger={({ toggle, ref }) => (
                            <button ref={ref} onClick={toggle} className={styles.dropdownTrigger}>
                                {activeTabLabel}
                                <IconChevronDown />
                            </button>
                        )}
                        placement="bottom-left"
                    />
                </div>
                <button onClick={closeTop} className={styles.closeButton}>
                    <IconClose />
                </button>
            </div>
		<div className={styles.modalTariffsBottom}>
               <div className={styles.cards}>
                {tariffs.map((tariff) => (
                    <TariffCard 
                        key={tariff.id} 
                        tariff={tariff} 
                        activeTab={activeTab} 
                        currentPlanId={currentPlanId}
                        onPurchase={handlePurchase}
                        purchasingPlanId={purchasingPlanId}
                    />
                ))}
               </div>
            </div>
		</div>
	);
}