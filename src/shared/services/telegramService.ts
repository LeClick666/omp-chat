import { API_BASE_URL } from '../config/api';

export type TelegramLinkResponse = {
	link: string;
	hash: string;
	expiresAt: string;
};

export type TelegramStatusResponse = {
	linked: boolean;
	username: string | null;
};

export type TelegramBotAuthResponse = {
	token: string;
	telegramUrl: string;
	expiresIn: number;
};

export type TelegramBotAuthStatus = 'pending' | 'success' | 'rejected' | 'expired';

export type TelegramBotStatusResponse = {
	status: TelegramBotAuthStatus;
};

export class TelegramService {
	static async generateLink(): Promise<TelegramLinkResponse> {
		const response = await fetch(`${API_BASE_URL}/v1/auth/telegram/link`, {
			method: 'POST',
			credentials: 'include',
		});

		if (!response.ok) {
			const data = await response.json().catch(() => ({}));
			throw new Error(data.error || `Failed to generate link: ${response.status}`);
		}

		return response.json();
	}

	static async getStatus(): Promise<TelegramStatusResponse> {
		const response = await fetch(`${API_BASE_URL}/v1/auth/telegram/status`, {
			method: 'GET',
			credentials: 'include',
		});

		if (!response.ok) {
			throw new Error(`Failed to get status: ${response.status}`);
		}

		return response.json();
	}

	static async getTelegramBotAuthLink(): Promise<TelegramBotAuthResponse> {
		const response = await fetch(`${API_BASE_URL}/v1/auth/telegrambot`, {
			method: 'GET',
			credentials: 'include',
		});

		if (!response.ok) {
			const data = await response.json().catch(() => ({}));
			throw new Error(data.error || `Failed to get Telegram auth link: ${response.status}`);
		}

		return response.json();
	}

	static async checkTelegramBotAuthStatus(token: string): Promise<TelegramBotStatusResponse> {
		const response = await fetch(`${API_BASE_URL}/v1/auth/telegrambot/${token}`, {
			method: 'GET',
			credentials: 'include',
		});

		if (!response.ok) {
			const data = await response.json().catch(() => ({}));
			throw new Error(data.error || `Failed to check auth status: ${response.status}`);
		}

		return response.json();
	}
}
