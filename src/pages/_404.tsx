import { useEffect } from 'preact/hooks';


export function NotFound() {
	useEffect(() => {
		window.history.pushState({}, '', '/');
		window.dispatchEvent(new PopStateEvent('popstate'));
	}, []);

	return null;
}
