import { useState, useCallback } from 'preact/hooks';
import { API_BASE_URL } from '@/shared/config/api';
import { useModalStore } from '@/shared/store/modal.store';
import styles from './ModalEmail.module.scss';

type ModalEmailProps = {
	onSuccess: () => void;
};

export function ModalEmail({ onSuccess }: ModalEmailProps) {
	const [email, setEmail] = useState('');
	const [isLoading, setIsLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const closeTop = useModalStore((s) => s.closeTop);

	const isValidEmail = (email: string) => {
		return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
	};

	const handleSubmit = useCallback(async () => {
		if (!email.trim()) {
			setError('Введите email');
			return;
		}

		if (!isValidEmail(email)) {
			setError('Введите корректный email');
			return;
		}

		setIsLoading(true);
		setError(null);

		try {
			const response = await fetch(`${API_BASE_URL}/v1/user/email`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
				},
				credentials: 'include',
				body: JSON.stringify({ email }),
			});

			const data = await response.json();

			if (!response.ok) {
				if (data.emailAlreadySet) {
					setError('Email уже привязан к аккаунту');
				} else {
					setError(data.error || 'Не удалось сохранить email');
				}
				setIsLoading(false);
				return;
			}

			closeTop();
			onSuccess();
		} catch (err) {
			console.error('Email save error:', err);
			setError('Ошибка сохранения. Попробуйте позже.');
			setIsLoading(false);
		}
	}, [email, closeTop, onSuccess]);

	const handleKeyDown = (e: KeyboardEvent) => {
		if (e.key === 'Enter' && !isLoading) {
			handleSubmit();
		}
	};

	return (
		<div className={styles.modalEmail}>
			<div className={styles.header}>
				<h1>Укажите email</h1>
			</div>
			<p>Для оплаты необходимо указать email. На него будут отправлены чеки и информация о подписке.</p>
			<div className={styles.inputBlock}>
				<input
					type="email"
					placeholder="Email"
					value={email}
					onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
					onKeyDown={handleKeyDown}
					disabled={isLoading}
					autoFocus
				/>
				<button onClick={handleSubmit} disabled={isLoading || !email.trim()}>
					{isLoading ? 'Сохранение...' : 'Продолжить'}
				</button>
				{error && <p className={styles.errorText}>{error}</p>}
			</div>
		</div>
	);
}
