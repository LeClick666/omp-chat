import { create } from 'zustand';
import type { ComponentChild } from 'preact';

export type ModalRendererContext = {
	id: string;
	close: () => void;
};

export type ModalContent = ComponentChild | ((ctx: ModalRendererContext) => ComponentChild);

export type ModalOptions = {
	label?: string;
	dismissible?: boolean; // close on overlay click / Escape
	onClose?: () => void;
};

export type ModalEntry = ModalOptions & {
	id: string;
	content: ModalContent;
	dismissible: boolean;
};

type ModalState = {
	stack: ModalEntry[];
	addModal: (content: ModalContent, options?: ModalOptions) => { id: string; close: () => void };
	setDismissible: (id: string, dismissible: boolean) => void;
	closeModal: (id: string) => void;
	closeTop: () => void;
	clear: () => void;
};

function generateId(): string {
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
		const r = Math.random() * 16 | 0;
		const v = c === 'x' ? r : (r & 0x3 | 0x8);
		return v.toString(16);
	});
}

export const useModalStore = create<ModalState>((set, get) => ({
	stack: [],
	addModal: (content, options) => {
		const id = generateId();
		const entry: ModalEntry = {
			id,
			content,
			label: options?.label,
			dismissible: options?.dismissible ?? true,
			onClose: options?.onClose
		};
		set((state) => ({ stack: [...state.stack, entry] }));
		return {
			id,
			close: () => get().closeModal(id)
		};
	},
	setDismissible: (id, dismissible) => set(state => ({
		stack: state.stack.map(entry => entry.id === id ? { ...entry, dismissible } : entry),
	})),
	closeModal: (id) => {
		const { stack } = get();
		const idx = stack.findIndex((m) => m.id === id);
		if (idx === -1) return;
		const [closing] = stack.splice(idx, 1);
		set({ stack: [...stack] });
		closing?.onClose?.();
	},
	closeTop: () => {
		const { stack } = get();
		if (stack.length === 0) return;
		const top = stack[stack.length - 1];
		get().closeModal(top.id);
	},
	clear: () => set({ stack: [] })
}));

// Convenience helper to add a modal from anywhere without importing the store hook in components
export const addModal = (content: ModalContent, options?: ModalOptions) => {
	return useModalStore.getState().addModal(content, options);
};


