import { useUIStore } from '../store/ui.store';

export function useDarkMode(): boolean {
    const theme = useUIStore(state => state.theme);
    
    // Вычисляем актуальную тему
    const actualTheme = theme === 'system' 
        ? (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : theme;
    
    return actualTheme === 'dark' || actualTheme === 'oled';
}
