import { useState, useCallback, useRef, useEffect } from 'preact/hooks';
import { IconYandex } from '@/shared/icons/brands/IconYandex';
import { IconVK } from '@/shared/icons/brands/IconVK';
import { IconGoogle } from '@/shared/icons/brands/IconGoogle';
import { IconTelegram } from '@/shared/icons/brands/IconTelegram';
import { TelegramService } from '@/shared/services/telegramService';
import { API_BASE_URL } from '@/shared/config/api';
import { useAuthStore } from '@/shared/store/auth.store';
import { useModalStore } from '@/shared/store/modal.store';
import styles from './ModalAuth.module.scss';

type TelegramAuthState = 'idle' | 'loading' | 'polling' | 'success' | 'error';

export function ModalAuth() {
	const [telegramState, setTelegramState] = useState<TelegramAuthState>('idle');
	const [telegramError, setTelegramError] = useState<string | null>(null);
	const pollIntervalRef = useRef<number | null>(null);
	const timeoutRef = useRef<number | null>(null);
	const checkAuth = useAuthStore((s) => s.checkAuth);
	const closeTop = useModalStore((s) => s.closeTop);

	const cleanup = useCallback(() => {
		if (pollIntervalRef.current) {
			clearInterval(pollIntervalRef.current);
			pollIntervalRef.current = null;
		}
		if (timeoutRef.current) {
			clearTimeout(timeoutRef.current);
			timeoutRef.current = null;
		}
	}, []);

	useEffect(() => {
		return cleanup;
	}, [cleanup]);

	const handleTelegramAuth = useCallback(async () => {
		cleanup();
		setTelegramState('loading');
		setTelegramError(null);

		try {
			const { token, telegramUrl, expiresIn } = await TelegramService.getTelegramBotAuthLink();

			window.open(telegramUrl, '_blank');
			setTelegramState('polling');

			pollIntervalRef.current = window.setInterval(async () => {
				try {
					const { status } = await TelegramService.checkTelegramBotAuthStatus(token);

					if (status === 'success') {
						cleanup();
						setTelegramState('success');
						await checkAuth();
						closeTop();
					} else if (status === 'rejected') {
						cleanup();
						setTelegramState('error');
						setTelegramError('Авторизация отклонена');
					} else if (status === 'expired') {
						cleanup();
						setTelegramState('error');
						setTelegramError('Время авторизации истекло');
					}
				} catch (err) {
					console.error('Telegram polling error:', err);
				}
			}, 3000);

			timeoutRef.current = window.setTimeout(() => {
				cleanup();
				setTelegramState('error');
				setTelegramError('Время авторизации истекло');
			}, expiresIn * 1000);

		} catch (err) {
			console.error('Telegram auth error:', err);
			setTelegramState('error');
			setTelegramError('Не удалось получить ссылку для авторизации');
		}
	}, [cleanup, checkAuth, closeTop]);

	const getTelegramButtonText = () => {
		switch (telegramState) {
			case 'loading':
				return 'Загрузка...';
			case 'polling':
				return 'Ожидание авторизации...';
			case 'success':
				return 'Авторизация успешна!';
			case 'error':
				return 'Войти через Telegram';
			default:
				return 'Войти через Telegram';
		}
	};

	return (
		<div className={styles.modalAuth}>
			<div className={styles.header}>
				<h1>Войти или<br />зарегистрироваться</h1>
            </div>
			<p>Вы получите быстрые ответы, сможете загружать файлы, изображения, видео и многое другое.</p>
			<div className={styles.fastLoginBlock}>
				<button onClick={() => {
					window.location.href = `${API_BASE_URL}/v1/auth/yandex`;
				}} className={styles.button}><IconYandex /> Войти через Яндекс</button>
				<button onClick={() => {
					window.location.href = `${API_BASE_URL}/v1/auth/vk`;
				}} className={styles.button}><IconVK /> Войти через ВК</button>
				<button onClick={() => {
					window.location.href = `${API_BASE_URL}/v1/auth/google`;
				}} className={styles.button}><IconGoogle /> Войти через Google</button>
				<button
					onClick={handleTelegramAuth}
					disabled={telegramState === 'loading' || telegramState === 'polling'}
					className={`${styles.button} ${telegramState === 'polling' ? styles.buttonPolling : ''}`}
				>
					<IconTelegram size={18} /> {getTelegramButtonText()}
				</button>
				{telegramError && (
					<p className={styles.errorText}>{telegramError}</p>
				)}
			</div>
		</div>
	);
}