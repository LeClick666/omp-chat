import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { TelegramService } from '@/shared/services/telegramService';
import { useAuthStore } from '@/shared/store/auth.store';
import { addModal } from '@/shared/store/modal.store';
import { ModalTariffs } from '@/shared/components/Modals/_/components/ModalTariffs';
import styles from './AuthTelegram.module.scss';

type AuthStatus = 'loading' | 'success' | 'error' | 'expired';

export function AuthTelegram() {
	const location = useLocation();
	const [status, setStatus] = useState<AuthStatus>('loading');
	const [errorMessage, setErrorMessage] = useState<string>('');
	const checkAuth = useAuthStore((s) => s.checkAuth);

	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const token = params.get('token');
		const redirect = params.get('redirect') || '/';

		if (!token) {
			setStatus('error');
			setErrorMessage('Токен не найден');
			return;
		}

		const authenticate = async () => {
			try {
				const response = await TelegramService.checkTelegramBotAuthStatus(token);

				if (response.status === 'success') {
					setStatus('success');

					// Обновляем состояние авторизации
					await checkAuth();

					// Редирект на главную с небольшой задержкой
					setTimeout(() => {
						// Если редирект на /pricing - открываем модалку тарифов
						if (redirect === '/pricing' || redirect.includes('pricing')) {
							window.history.pushState({}, '', '/');
							window.dispatchEvent(new PopStateEvent('popstate'));

							// Открываем модалку тарифов после редиректа
							setTimeout(() => {
								addModal(<ModalTariffs />);
							}, 100);
						} else {
							window.history.pushState({}, '', redirect);
							window.dispatchEvent(new PopStateEvent('popstate'));
						}
					}, 500);
				} else if (response.status === 'expired') {
					setStatus('expired');
					setErrorMessage('Ссылка устарела. Запросите новую в боте.');
				} else if (response.status === 'rejected') {
					setStatus('error');
					setErrorMessage('Авторизация отклонена');
				} else if (response.status === 'pending') {
					// Сессия еще pending - это не должно случиться для generate токенов
					setStatus('error');
					setErrorMessage('Ошибка авторизации. Попробуйте снова.');
				}
			} catch (error) {
				console.error('Auth error:', error);
				setStatus('error');
				setErrorMessage(error instanceof Error ? error.message : 'Произошла ошибка');
			}
		};

		authenticate();
	}, []);

	return (
		<div className={styles.container}>
			<div className={styles.card}>
				{status === 'loading' && (
					<>
						<div className={styles.spinner} />
						<p className={styles.text}>Авторизация...</p>
					</>
				)}

				{status === 'success' && (
					<>
						<div className={styles.successIcon}>✓</div>
						<p className={styles.text}>Успешно!</p>
						<p className={styles.subtext}>Перенаправление...</p>
					</>
				)}

				{status === 'error' && (
					<>
						<div className={styles.errorIcon}>✕</div>
						<p className={styles.text}>Ошибка</p>
						<p className={styles.subtext}>{errorMessage}</p>
						<a href="/" className={styles.link}>На главную</a>
					</>
				)}

				{status === 'expired' && (
					<>
						<div className={styles.expiredIcon}>⏰</div>
						<p className={styles.text}>Ссылка устарела</p>
						<p className={styles.subtext}>{errorMessage}</p>
						<a href="/" className={styles.link}>На главную</a>
					</>
				)}
			</div>
		</div>
	);
}
