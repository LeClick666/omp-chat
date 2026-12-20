import { create } from 'zustand';
import { managed, updates } from '@/shared/services/omp';
import type { Transcript } from '@/shared/hooks/useStreamReconnect';
import { useChatStore } from './chat.store';

const preference = 'omp:automaticUpdates';
const checkInterval = 6 * 60 * 60 * 1000;
const retryInterval = 15 * 60 * 1000;

type Release = { version: string; url: string };
type UpdatesState = {
    automatic: boolean;
    setAutomatic: (automatic: boolean) => void;
    release: Release | null | undefined;
    checking: boolean;
    checkFailed: boolean;
    check: (background?: boolean) => Promise<void>;
    chatsBusy: boolean;
    stage: 'idle' | 'review' | 'installing' | 'restarting' | 'failed' | 'restartFailed' | 'ready';
    install: () => Promise<void>;
};

function loadPreference() {
    try { return localStorage.getItem(preference) !== 'false'; } catch { return true; }
}

export const activeChatBusy = (chat: Transcript & { pending: boolean }) =>
    chat.pending || chat.running || chat.compacting || chat.loading || chat.queueLoading ||
    chat.queue.length > 0 || !!chat.queueEdit || chat.subagents.length > 0;

async function readJson<T>(url: string, options: RequestInit): Promise<T> {
    const response = await fetch(url, { cache: 'no-store', ...options });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
}

async function waitForRestart(version: string) {
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
        const { promise, resolve } = Promise.withResolvers<void>();
        setTimeout(resolve, 200);
        await promise;
        try {
            const config = await readJson<{ version: string }>('/omp-config.json', { signal: AbortSignal.timeout(2500) });
            if (config.version === version) return true;
        } catch { /* The local server briefly disappears during restart. */ }
    }
    return false;
}

let nextCheck = 0;
let backgroundCheck: AbortController | undefined;

export const useUpdatesStore = create<UpdatesState>((set, get) => ({
    automatic: loadPreference(),
    setAutomatic(automatic) {
        if (get().automatic === automatic) return;
        try { localStorage.setItem(preference, String(automatic)); } catch { /* Keep this tab's setting. */ }
        set({ automatic });
    },
    release: undefined,
    checking: false,
    checkFailed: false,
    async check(background = false) {
        const { automatic, checking, stage } = get();
        if (!updates || checking || stage !== 'idle') return;
        if (background && (!automatic || document.hidden || !navigator.onLine || Date.now() < nextCheck)) return;
        const controller = new AbortController();
        if (background) backgroundCheck = controller;
        const timeout = setTimeout(() => controller.abort(), 20_000);
        set({ checking: true, checkFailed: false });
        try {
            const release = await readJson<Release | null>('/omp-update', { signal: controller.signal });
            nextCheck = Date.now() + checkInterval;
            set({ release });
        } catch {
            // A failed automatic check should never interrupt a conversation.
            if (!background) set({ checkFailed: true });
            else if (!controller.signal.aborted) {
                nextCheck = Date.now() + retryInterval;
                if (get().release === null) set({ release: undefined });
            }
        } finally {
            clearTimeout(timeout);
            backgroundCheck = undefined;
            set({ checking: false });
        }
    },
    chatsBusy: false,
    stage: 'idle',
    async install() {
        const { stage, checking, release } = get();
        const busy = () => activeChatBusy(useChatStore.getState()) || get().chatsBusy;
        if (!managed || !updates || !release || checking || busy()) return;
        if (stage === 'idle' || stage === 'installing' || stage === 'restarting') return;
        if (stage === 'review' || stage === 'failed') {
            set({ stage: 'installing' });
            try {
                const installed = await readJson<{ version: string }>('/omp-update', {
                    method: 'POST', headers: { 'X-OMP-Version': release.version }, signal: AbortSignal.timeout(180_000),
                });
                if (installed.version !== release.version) throw new Error('Unexpected version');
            } catch {
                set({ stage: 'failed' });
                return;
            }
        }
        set({ stage: 'restarting' });
        if (!await waitForRestart(release.version)) set({ stage: 'restartFailed' });
        else if (busy()) set({ stage: 'ready' });
        else window.location.reload();
    },
}));

export function bindUpdateChecks() {
    if (!updates) return;
    const check = () => void useUpdatesStore.getState().check(true);
    function sync(event: StorageEvent) {
        if (event.key === preference || event.key === null) useUpdatesStore.setState({ automatic: loadPreference() });
    }
    let timer: number | undefined;
    function schedule(enabled: boolean) {
        if (enabled) {
            check();
            timer = window.setInterval(check, retryInterval);
            window.addEventListener('online', check);
            document.addEventListener('visibilitychange', check);
        } else {
            window.clearInterval(timer);
            window.removeEventListener('online', check);
            document.removeEventListener('visibilitychange', check);
            backgroundCheck?.abort();
        }
    }
    const unsubscribe = useUpdatesStore.subscribe(({ automatic }, old) => {
        if (automatic !== old.automatic) schedule(automatic);
    });
    schedule(useUpdatesStore.getState().automatic);
    window.addEventListener('storage', sync);
    return () => {
        unsubscribe();
        window.removeEventListener('storage', sync);
        schedule(false);
    };
}
