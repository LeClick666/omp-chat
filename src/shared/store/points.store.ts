import { create } from 'zustand';
import { API_BASE_URL } from '../config/api';

type PointsState = {
	// Active type - determines how to display balance (points or messages)
	activeType: 'points' | 'messages';
	balance: number;
	limit: number;
	isLoading: boolean;
	error: string | null;
	isInitialized: boolean;
	// Telegram integration
	hasTelegram: boolean;
	resetsAt: string | null;
	setActiveType: (type: 'points' | 'messages') => void;
	setBalance: (balance: number) => void;
	setLimit: (limit: number) => void;
	setLoading: (loading: boolean) => void;
	setError: (error: string | null) => void;
	setHasTelegram: (hasTelegram: boolean) => void;
	updateBalance: (type: 'points' | 'messages', balance: number, limit?: number) => void;
	fetchBalance: () => Promise<void>;
};

export const usePointsStore = create<PointsState>((set, get) => ({
	activeType: 'points',
	balance: 0,
	limit: 100,
	isLoading: false,
	error: null,
	isInitialized: false,
	hasTelegram: false,
	resetsAt: null,

	setActiveType: (activeType) => set({ activeType }),

	setBalance: (balance) => set({ balance }),

	setLimit: (limit) => set({ limit }),

	setLoading: (isLoading) => set({ isLoading }),

	setError: (error) => set({ error }),

	setHasTelegram: (hasTelegram) => set({ hasTelegram }),

	updateBalance: (type, balance, limit) => {
		set({
			activeType: type,
			balance,
			...(limit !== undefined && { limit }),
			isInitialized: true
		});
	},

	fetchBalance: async () => {
		// Don't fetch if already loading
		if (get().isLoading) return;
		
		set({ isLoading: true, error: null });

		try {
			const response = await fetch(`${API_BASE_URL}/v1/user/points`, {
				credentials: 'include',
			});

			if (!response.ok) {
				throw new Error(`Failed to fetch balance: ${response.status}`);
			}

		const data = await response.json();
		set({
			activeType: data.type,
			balance: data.value,
			limit: data.limit,
			hasTelegram: data.hasTelegram ?? false,
			resetsAt: data.resetsAt ?? null,
			isLoading: false,
			isInitialized: true
		});
		} catch (error) {
			console.error('Failed to fetch balance:', error);
			const errorMessage = error instanceof Error ? error.message : 'Failed to fetch balance';
			set({ 
				isLoading: false,
				error: errorMessage
			});
		}
	},
}));

