import { render } from 'preact';
import { Home } from './pages/Home';
import { Aside } from './shared/components/Aside';
import { ImagePreview } from './shared/components/ImagePreview';
import { Modals } from './shared/components/Modals';
import { useUIStore } from './shared/store/ui.store';
import { useSwipeGesture } from './shared/hooks/useSwipeGesture';
import { syncChatFromUrl } from './shared/hooks/useChatRouting';
import './style.scss';

export function App() {
    useSwipeGesture();
    return (
        <>
            <Modals />
            <Aside />
            <ImagePreview />
            <Home />
        </>
    );
}

const { isSidebarVisible, theme } = useUIStore.getState();
document.body.classList.toggle('sidebarHidden', !isSidebarVisible);
if (theme !== 'system') document.documentElement.classList.add(`theme-${theme}`);
syncChatFromUrl();
render(<App />, document.getElementById('app')!);
