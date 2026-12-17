import { useEffect } from 'preact/hooks';
import { create } from 'zustand';
import { request, type ProviderUsage } from '@/shared/services/omp';

type UsageState = {
    data: ProviderUsage | null;
    loading: boolean;
    failed: boolean;
};

// The sidebar and the context popover share a single provider snapshot.
const useUsage = create<UsageState>(() => ({ data: null, loading: false, failed: false }));
let lastRead = 0;

async function refresh(force = false) {
    if (useUsage.getState().loading || (!force && Date.now() - lastRead < 30_000)) return;
    useUsage.setState({ loading: true, failed: false });
    try {
        const data = await request<ProviderUsage>(force ? 'provider-usage?refresh=true' : 'provider-usage');
        useUsage.setState({ data, loading: false });
    } catch {
        useUsage.setState({ failed: true, loading: false });
    } finally {
        lastRead = Date.now();
    }
}

export function useProviderUsage() {
    const state = useUsage();
    useEffect(() => {
        const update = () => { if (!document.hidden) void refresh(); };
        update();
        const timer = window.setInterval(update, 60_000);
        document.addEventListener('visibilitychange', update);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', update);
        };
    }, []);
    return { ...state, refresh };
}
