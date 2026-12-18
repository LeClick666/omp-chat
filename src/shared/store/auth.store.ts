import { create } from 'zustand';
import { API_BASE_URL } from '../config/api';

export type Plan = {
	id: string;
	name: string;
	expiresAt?: string;
	startedAt?: string;
};

export type User = {
	id: string;
	email?: string;
	name?: string;
	avatar?: string;
	hasChats?: boolean;
	plan?: Plan | null;
};

type AuthState = {
	user: User | null;
	isLoading: boolean;
	isAuthenticated: boolean;
	error: string | null;
	isInitialized: boolean;
	setUser: (user: User | null) => void;
	setLoading: (loading: boolean) => void;
	setError: (error: string | null) => void;
	setHasChats: (hasChats: boolean) => void;
	setInitialized: (initialized: boolean) => void;
	logout: () => void;
	checkAuth: () => Promise<void>;
};

class AuthError extends Error {
	constructor(message: string, public statusCode?: number) {
		super(message);
		this.name = 'AuthError';
	}
}

const checkUserAuth = async (): Promise<User> => {
	try {
		const response = await fetch(`${API_BASE_URL}/v1/user`, {
			method: 'GET',
			headers: {
				'Content-Type': 'application/json',
			},
			credentials: 'include',
		});

		if (!response.ok) {
			if (response.status === 401) {
				throw new AuthError('Unauthorized', 401);
			}
			throw new AuthError(`HTTP error! status: ${response.status}`, response.status);
		}

		const userData = await response.json();
		return userData;
	} catch (error) {
		if (error instanceof AuthError) {
			throw error;
		}
		throw new Error(error instanceof Error ? error.message : 'Network error');
	}
};

export const useAuthStore = create<AuthState>((set, get) => ({
	user: null,
	isLoading: false,
	isAuthenticated: false,
	error: null,
	isInitialized: false,

	setUser: (user) => set({ 
		user, 
		isAuthenticated: !!user 
	}),
	
	setLoading: (isLoading) => set({ isLoading }),
	setError: (error) => set({ error }),
	setInitialized: (isInitialized) => set({ isInitialized }),
	
	setHasChats: (hasChats) => set((state) => ({
		user: state.user ? { ...state.user, hasChats } : null
	})),

	logout: async () => {
		set({ isLoading: true });
		
		try {
			await fetch(`${API_BASE_URL}/v1/logout`, {
				method: 'POST',
				credentials: 'include',
			});
		} catch (error) {
			console.error('Logout request failed:', error);
		} finally {
			set({ 
				user: null, 
				isAuthenticated: false, 
				error: null,
				isLoading: false
			});
			
			// Redirect to home page after logout
			window.history.pushState({}, '', '/');
			window.dispatchEvent(new PopStateEvent('popstate'));
		}
	},

	checkAuth: async () => {
		set({ isLoading: true, error: null });

		try {
			const user = await checkUserAuth();
			set({ user, isAuthenticated: true, isLoading: false });
		} catch (error) {
			console.error('Auth check failed:', error);
			
			const errorMessage = error instanceof AuthError && error.statusCode === 401 
				? 'Session expired' 
				: error instanceof Error ? error.message : 'Auth check failed';
			
			set({ user: null, isAuthenticated: false, isLoading: false, error: errorMessage });
		}
	},
}));