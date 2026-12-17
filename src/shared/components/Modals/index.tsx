import { useEffect } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import styles from './Modal.module.scss';
import { useModalStore, type ModalEntry, type ModalRendererContext } from '@/shared/store/modal.store';

function ModalOverlay({ entry }: { entry: ModalEntry }) {
	const close = useModalStore((s) => s.closeModal);
	const onOverlayClick = () => {
		if (!entry.dismissible) return;
		close(entry.id);
	};
	return (
		<div className={`${styles.overlay}`} onMouseDown={onOverlayClick} />
	);
}

function ModalContainer({ entry }: { entry: ModalEntry }) {
	const close = useModalStore((s) => s.closeModal);
	const ctx: ModalRendererContext = {
		id: entry.id,
		close: () => close(entry.id)
	};
	const content = typeof entry.content === 'function' ? entry.content(ctx) : entry.content;
	const onModalClick = (e: MouseEvent) => {
		e.stopPropagation();
	};
	return (
		<div className={`${styles.modal}`}
			role="dialog"
			aria-label={entry.label}
			aria-modal="true"
			onMouseDown={onModalClick}>
			{content}
		</div>
	);
}

export function Modals() {
	const stack = useModalStore((s) => s.stack);
	const closeTop = useModalStore((s) => s.closeTop);

	useEffect(() => {
		function onEsc(e: KeyboardEvent) {
			if (e.key === 'Escape') {
				const top = stack[stack.length - 1];
				if (top?.dismissible) closeTop();
			}
		}
		document.addEventListener('keydown', onEsc);
		return () => document.removeEventListener('keydown', onEsc);
	}, [stack, closeTop]);

	if (stack.length === 0) return null;

	return createPortal(
		<div className={styles.modalsRoot}>
			{stack.map((entry) => {
				return <ModalContainer key={entry.id} entry={entry} />;
			})}
			<ModalOverlay entry={stack[stack.length - 1]} />
		</div>,
		document.body
	);
}

export default Modals;