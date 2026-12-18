import { useState, useEffect } from 'preact/hooks';
import { useAuthStore } from '@/shared/store/auth.store';
import { addModal } from '@/shared/store/modal.store';
import { ModalTariffs } from '@/shared/components/Modals/_/components/ModalTariffs';
import { API_BASE_URL } from '@/shared/config/api';
import { IconTrash } from '@/shared/icons/IconTrash';
import styles from './ModalSettingsPayment.module.scss';

type PaymentMethod = {
    id: string;
    brand: string;
    last4: string;
    is_default: boolean;
    status: string;
};

const TariffButton = () => {
    return (
        <button className={styles.openTariffsButton} onClick={() => {
            addModal(<ModalTariffs />);
        }}>
            Тарифные планы
        </button>
    );
};

const CancelSubscriptionButton = ({ 
    cancelAtPeriodEnd, 
    onClick 
}: { 
    cancelAtPeriodEnd: boolean; 
    onClick: () => void;
}) => {
    return (
        <button 
            className={`${styles.cancelSubscriptionButton} ${cancelAtPeriodEnd ? styles.green : ''}`}
            onClick={onClick}
        >
            {cancelAtPeriodEnd ? 'Включить автопродление' : 'Отключить автопродление'}
        </button>
    );
};

const PaymentMethods = () => {
    const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
    const [isPaymentMethodsLoading, setIsPaymentMethodsLoading] = useState<boolean>(true);

    // Загрузка методов оплаты
    const fetchPaymentMethods = async () => {
        try {
            setIsPaymentMethodsLoading(true);
            const response = await fetch(`${API_BASE_URL}/v1/pay/methods`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'include',
            });

            if (response.ok) {
                const data = await response.json();
                setPaymentMethods(data || []);
            }
        } catch (error) {
            console.error('Failed to fetch payment methods:', error);
            setPaymentMethods([]);
        } finally {
            setIsPaymentMethodsLoading(false);
        }
    };

    // Установка метода оплаты по умолчанию
    const setDefaultPaymentMethod = async (methodId: string) => {
        try {
            const response = await fetch(`${API_BASE_URL}/v1/pay/methods/${methodId}/default`, {
                method: 'PUT',
                credentials: 'include',
            });

            if (response.ok) {
                await fetchPaymentMethods();
            }
        } catch (error) {
            console.error('Failed to set default payment method:', error);
        }
    };

    // Удаление метода оплаты
    const deletePaymentMethod = async (methodId: string) => {
        try {
            const response = await fetch(`${API_BASE_URL}/v1/pay/methods/${methodId}`, {
                method: 'DELETE',
                credentials: 'include',
            });

            if (response.ok) {
                await fetchPaymentMethods();
            }
        } catch (error) {
            console.error('Failed to delete payment method:', error);
        }
    };

	useEffect(() => {
		fetchPaymentMethods();
	}, []);

	if (isPaymentMethodsLoading && paymentMethods.length === 0) {
		return null;
	}

    return (
        <div className={styles.paymentMethods}>
			{paymentMethods.length === 0 ? (
				<span className={styles.noPaymentMethods}>Нет сохраненных способов оплаты</span>
			) : (
				paymentMethods.map((method) => (
					<div key={method.id} className={styles.paymentMethodCard}>
						<div className={styles.paymentMethodInfo}>
							<div className={styles.paymentMethodBrand}>
								{method.brand}
							</div>
							<div className={styles.paymentMethodLast4}>
								•••• {method.last4}
							</div>
						</div>
						<div className={styles.paymentMethodActions}>
							{method.is_default ? (
								<span className={styles.defaultBadge}>По умолчанию</span>
							) : (
								<button
									className={styles.setDefaultButton}
									onClick={() => setDefaultPaymentMethod(method.id)}
								>
									Установить по умолчанию
								</button>
							)}
							<button
								className={styles.deleteButton}
								onClick={() => {
									if (confirm('Вы уверены, что хотите удалить этот способ оплаты?')) {
										deletePaymentMethod(method.id);
									}
								}}
							>
								<IconTrash />
							</button>
						</div>
					</div>
				))
			)}
		</div>
    );
};

export function ModalSettingsPayment() {
    const user = useAuthStore((s) => s.user);
    const [cancelAtPeriodEnd, setCancelAtPeriodEnd] = useState<boolean>(false);
    const [isAccountSettingsLoaded, setIsAccountSettingsLoaded] = useState<boolean>(false);

    // Загрузка настроек аккаунта
    const fetchAccountSettings = async () => {
        try {
            setIsAccountSettingsLoaded(false);
            const response = await fetch(`${API_BASE_URL}/v1/settings/account`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'include',
            });

            if (response.ok) {
                const data = await response.json();
                setCancelAtPeriodEnd(data.cancel_at_period_end || false);
                setIsAccountSettingsLoaded(true);
            }
        } catch (error) {
            console.error('Failed to fetch account settings:', error);
            setIsAccountSettingsLoaded(false);
        }
    };

    // Обновление настроек автопродления
    const toggleAutoRenewal = async () => {
        // Если автопродление включено и мы хотим его отключить, показываем подтверждение
        if (!cancelAtPeriodEnd) {
            if (!confirm('Вы действительно хотите отключить автопродление подписки?')) {
                return;
            }
        }

        try {
            const response = await fetch(`${API_BASE_URL}/v1/settings/account`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'include',
                body: JSON.stringify({ cancel_at_period_end: !cancelAtPeriodEnd }),
            });

            if (response.ok && response.status === 200) {
                const data = await response.json();
                setCancelAtPeriodEnd(data.cancel_at_period_end);
            }
        } catch (error) {
            console.error('Failed to update account settings:', error);
        }
    };

    // Загрузка настроек при монтировании компонента
    useEffect(() => {
        if (user?.plan) {
            fetchAccountSettings();
        }
    }, [user?.plan]);

    return (
        <div className={styles.settingsContainer}>
            <h3>Учетная запись</h3>
            <hr />
            <div className={styles.settingItems}>
                <div className={styles.settingItems__item}>
                    <span>Почта</span>
                    <span>{user?.email}</span>
                </div>
                <hr />
                <div className={styles.settingItems__item}>
                    <span>Отображаемое имя</span>
                    <span>{user?.name}</span>
                </div>
                <hr />
                <div className={styles.settingItems__item}>
                    <span>Тарифный план</span>
                    {user?.plan ? (
                        <span className={styles.planName}>
                            {user?.plan?.name}
                            {user.plan.name !== 'Про' && <button onClick={() => {
                                addModal(<ModalTariffs />);
                            }} className={styles.planNameMoreButton}>
                                <span className={styles.planNameSeparator}>•</span>Улучшить
                            </button> }
                            {user.plan.expiresAt && <><span className={styles.planNameSeparator}>•</span>
                            <small>
                                до {user?.plan?.expiresAt ? new Date(user.plan.expiresAt).toLocaleDateString("ru-RU", {
                                        year: 'numeric',
                                        month: 'long',
                                        day: 'numeric'
                                    }) : ''}
                                </small>
                            </>}
                        </span>
                    ) : <TariffButton />}
                </div>
                {user?.plan && <div className={styles.settingItems__item}>
                    <span></span>
                    <span className={styles.tariffButtons}>
                        {isAccountSettingsLoaded && <>
						<CancelSubscriptionButton 
                            cancelAtPeriodEnd={cancelAtPeriodEnd}
                            onClick={toggleAutoRenewal}
                        />
                        <span className={styles.planNameSeparator}>•</span>
						</>}
                        <TariffButton />
                    </span>
                </div>}
                <hr />
                <div className={`${styles.settingItems__item} ${styles.paymentMethodsItem}`}>
                    <span>Способы оплаты</span>
                    <PaymentMethods />
                </div>
            </div>
        </div>
    );
}

