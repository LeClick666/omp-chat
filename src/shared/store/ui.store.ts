// ui.store.ts
import { create } from 'zustand';
import { compactThreshold, type CompactThreshold } from './autoCompact';

type Theme = 'system' | 'light' | 'dark' | 'oled';
type ToolDisplay = 'compact' | 'expanded' | 'hidden';

type UIState = {
    isSidebarVisible: boolean;
    isMobile: boolean;
    theme: Theme;
    toolDisplay: ToolDisplay;
    setToolDisplay: (display: ToolDisplay) => void;
    singleWorkBlock: boolean;
    setSingleWorkBlock: (enabled: boolean) => void;
    openWorkBlock: string | null;
    setOpenWorkBlock: (id: string | null) => void;
    autoCompact: CompactThreshold;
    setAutoCompact: (threshold: CompactThreshold) => void;
    imagePreview: string | null;
    toggleSidebar: () => void;
    setSidebarVisible: (visible: boolean, save?: boolean) => void;
    setIsMobile: (isMobile: boolean) => void;
    setTheme: (theme: Theme) => void;
    getActualTheme: () => 'light' | 'dark' | 'oled';
    setImagePreview: (url: string | null) => void;
};

// Local storage keys
const SIDEBAR_STORAGE_KEY = 'sidebarVisible';
const THEME_STORAGE_KEY = 'theme';
const TOOL_DISPLAY_KEY = 'toolDisplay';
const SINGLE_WORK_BLOCK_KEY = 'singleWorkBlock';
const AUTO_COMPACT_KEY = 'omp:autoCompact';

function loadAutoCompact() {
    try { return compactThreshold(localStorage.getItem(AUTO_COMPACT_KEY)); }
    catch { return compactThreshold(null); }
}

function loadToolDisplay(): ToolDisplay {
    try {
        const saved = localStorage.getItem(TOOL_DISPLAY_KEY);
        return saved === 'expanded' || saved === 'hidden' ? saved : 'compact';
    } catch {
        return 'compact';
    }
}

function loadSingleWorkBlock() {
    try { return localStorage.getItem(SINGLE_WORK_BLOCK_KEY) === 'true'; }
    catch { return false; }
}

// Helper function to detect system theme
const getSystemTheme = (): 'light' | 'dark' => {
    if (typeof window !== 'undefined' && window.matchMedia) {
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light'; // Default fallback
};

// Helper functions for local storage
const loadSidebarState = (): boolean => {
    try {
        const isMobile = window.innerWidth < 1024;
        
        // On mobile, always hide sidebar initially (ignore localStorage)
        if (isMobile) {
            return false;
        }
        
        // On desktop, use saved preference or default to visible
        const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);
        if (stored !== null) {
            return JSON.parse(stored);
        }
        
        return true; // Default for desktop
    } catch (error) {
        console.warn('Failed to load sidebar state from localStorage:', error);
        return window.innerWidth >= 1024;
    }
};

const saveSidebarState = (isVisible: boolean): void => {
    try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify(isVisible));
    } catch (error) {
        console.warn('Failed to save sidebar state to localStorage:', error);
    }
};

// Helper functions for theme management
const loadThemeState = (): Theme => {
    try {
        const stored = localStorage.getItem(THEME_STORAGE_KEY);
        if (stored && ['system', 'light', 'dark', 'oled'].includes(stored)) {
            return stored as Theme;
        }
        return 'system';
    } catch (error) {
        console.warn('Failed to load theme state from localStorage:', error);
        return 'system';
    }
};

const saveThemeState = (theme: Theme): void => {
    try {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (error) {
        console.warn('Failed to save theme state to localStorage:', error);
    }
};

const applyTheme = (theme: Theme): void => {
    const root = document.documentElement;
    
    // Remove existing theme classes
    root.classList.remove('theme-light', 'theme-dark', 'theme-oled');
    
    if (theme === 'system') {
        // Let CSS media queries handle it
        return;
    } else if (theme === 'light') {
        root.classList.add('theme-light');
    } else if (theme === 'dark') {
        root.classList.add('theme-dark');
    } else if (theme === 'oled') {
        root.classList.add('theme-oled');
    }
};

export const useUIStore = create<UIState>((set, get) => ({
    isSidebarVisible: loadSidebarState(),
    isMobile: typeof window !== 'undefined' ? window.innerWidth < 1024 : false,
    theme: loadThemeState(),
    autoCompact: loadAutoCompact(),
    setAutoCompact: autoCompact => {
        set({ autoCompact });
        try { localStorage.setItem(AUTO_COMPACT_KEY, String(autoCompact)); }
        catch (error) { console.warn('Не удалось сохранить порог автокомпакта', error); }
    },
    toolDisplay: loadToolDisplay(),
    setToolDisplay: toolDisplay => {
        set({ toolDisplay });
        try {
            localStorage.setItem(TOOL_DISPLAY_KEY, toolDisplay);
        } catch (error) {
            console.warn('Failed to save tool display:', error);
        }
    },
    singleWorkBlock: loadSingleWorkBlock(),
    setSingleWorkBlock: enabled => {
        set({ singleWorkBlock: enabled });
        try { localStorage.setItem(SINGLE_WORK_BLOCK_KEY, String(enabled)); }
        catch (error) { console.warn('Failed to save single work block:', error); }
    },
    openWorkBlock: null,
    setOpenWorkBlock: openWorkBlock => set({ openWorkBlock }),
    imagePreview: null,

    toggleSidebar: () => {
        const newVisible = !get().isSidebarVisible;
        set({ isSidebarVisible: newVisible });
        saveSidebarState(newVisible);
        
        // Add sidebarToggling class to enable transitions
        document.body.classList.add('sidebarToggling');
        
        if (newVisible) {
            document.body.classList.remove('sidebarHidden');
        } else {
            document.body.classList.add('sidebarHidden');
        }

        // Remove sidebarToggling class after transition completes (0.3s)
        setTimeout(() => {
            document.body.classList.remove('sidebarToggling');
        }, 300);
    },

    setSidebarVisible: (visible, save = true) => {
        set({ isSidebarVisible: visible });
        
        if (save) {
            saveSidebarState(visible);
        }
        
        // Add sidebarToggling class to enable transitions
        document.body.classList.add('sidebarToggling');
        
        if (visible) {
            document.body.classList.remove('sidebarHidden');
        } else {
            document.body.classList.add('sidebarHidden');
        }

        // Remove sidebarToggling class after transition completes (0.3s)
        setTimeout(() => {
            document.body.classList.remove('sidebarToggling');
        }, 300);
    },

    setIsMobile: (isMobile: boolean) => {
        set({ isMobile });
    },

    setTheme: (theme: Theme) => {
        set({ theme });
        saveThemeState(theme);
        applyTheme(theme);
    },

    getActualTheme: () => {
        const theme = get().theme;
        if (theme === 'system') {
            return getSystemTheme();
        }
        return theme;
    },

    setImagePreview: (url: string | null) => {
        set({ imagePreview: url });
    },
}));

// Initialize media query listener for mobile detection
if (typeof window !== 'undefined') {
    window.addEventListener('storage', event => {
        if (event.key === AUTO_COMPACT_KEY || event.key === null) {
            useUIStore.setState({ autoCompact: compactThreshold(event.newValue) });
        }
    });
    const mediaQuery = window.matchMedia('(max-width: 1023px)');
    
    // Set initial value
    useUIStore.getState().setIsMobile(mediaQuery.matches);
    
    // Listen for changes
    const handleMediaChange = (e: MediaQueryListEvent) => {
        const store = useUIStore.getState();
        store.setIsMobile(e.matches);
        
        // Auto-hide sidebar when switching to mobile
        if (e.matches && store.isSidebarVisible) {
            store.setSidebarVisible(false, false);
        }
    };
    
    mediaQuery.addEventListener('change', handleMediaChange);
}