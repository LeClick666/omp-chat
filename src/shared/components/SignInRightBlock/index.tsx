import styles from './SignInRightBlock.module.scss';
import { useModalStore } from '@/shared/store/modal.store';
import { ModalAuth } from '@/shared/components/Modals/_/components/ModalAuth';
import { useAuthStore } from '@/shared/store/auth.store';


export function SignInRightBlock() {
	console.log('SignInRightBlock');
	const openModal = useModalStore((s) => s.addModal);
	const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
	const isLoading = useAuthStore((s) => s.isLoading);
	const screenWidth = window.innerWidth;
	if (isAuthenticated || isLoading) return null;

	openModal(<ModalAuth />);

	return (
		<div className={styles.signInRightBlock}>
			<button className={styles.signInButton} onClick={() => openModal(<ModalAuth />)}>Войти</button>
            {screenWidth > 768 && <button className={styles.signUpButton} onClick={() => openModal(<ModalAuth />)}>Зарегистрироваться</button>}
		</div>
	);
}