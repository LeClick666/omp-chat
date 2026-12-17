import { create } from 'zustand';
import type { Update } from '@/shared/services/omp';
import { navigateToChat } from '@/shared/utils/navigation';
import { useChatStore } from './chat.store';
import { useModalStore } from './modal.store';
import { useUIStore } from './ui.store';

const soundKey = 'omp:completionSound';
const notifyKey = 'omp:completionNotifications';
const receiptsKey = 'omp:completions';
type Permission = NotificationPermission | 'unsupported';
type Receipt = { cursor?: Update['web']; time: number; unread: boolean; played: boolean; notice?: string };
type Completions = {
    receipts: ReadonlyMap<string, Receipt>;
    sound: boolean;
    notifications: boolean;
    permission: Permission;
    requesting: boolean;
    setSound: (enabled: boolean) => void;
    setNotifications: (enabled: boolean) => Promise<void>;
};

function load(key: string) {
    try { return localStorage.getItem(key); } catch { return null; }
}

function save(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { /* Keep this tab's preferences in memory. */ }
}

function readReceipts(fallback?: ReadonlyMap<string, Receipt>) {
    const stored = load(receiptsKey);
    if (stored) {
        try { return new Map<string, Receipt>(JSON.parse(stored)); } catch { /* Ignore damaged storage. */ }
    }
    return new Map(fallback);
}

function notificationPermission(): Permission {
    if (typeof Notification === 'undefined' || !Notification.requestPermission) return 'unsupported';
    return Notification.permission;
}

let audio: AudioContext | undefined;
function unlockAudio() {
    if (typeof AudioContext === 'undefined' || audio?.state === 'running') return;
    try {
        audio ??= new AudioContext();
        void audio.resume().catch(() => { /* Wait for another user gesture. */ });
    } catch { /* Audio may be disabled by the browser. */ }
}

function chime() {
    if (audio?.state !== 'running' || !useCompletionStore.getState().sound) return false;
    const now = audio.currentTime;
    for (const [frequency, delay] of [[660, 0], [880, .095]]) {
        const start = now + delay;
        const tone = audio.createOscillator();
        const volume = audio.createGain();
        tone.frequency.value = frequency;
        volume.gain.setValueAtTime(0, start);
        volume.gain.linearRampToValueAtTime(.055, start + .012);
        volume.gain.exponentialRampToValueAtTime(.0001, start + .23);
        tone.connect(volume).connect(audio.destination);
        tone.start(start);
        tone.stop(start + .24);
    }
    return true;
}

export const useCompletionStore = create<Completions>((set, get) => ({
    receipts: readReceipts(),
    sound: load(soundKey) !== 'false',
    notifications: load(notifyKey) === 'true',
    permission: notificationPermission(),
    requesting: false,
    setSound(sound) {
        if (sound) unlockAudio();
        set({ sound });
        save(soundKey, String(sound));
    },
    async setNotifications(enabled) {
        let permission = notificationPermission();
        if (enabled && permission === 'default') {
            set({ requesting: true });
            try { permission = await Notification.requestPermission(); }
            catch { permission = 'unsupported'; }
            if (!get().requesting) return;
        }
        const notifications = enabled && permission === 'granted';
        set({ notifications, permission, requesting: false });
        save(notifyKey, String(notifications));
    },
}));

function viewedChat() {
    const { chatId, loading, connectionError } = useChatStore.getState();
    if (!chatId || loading || connectionError || document.visibilityState !== 'visible' || !document.hasFocus()) return null;
    const { imagePreview, isMobile, isSidebarVisible } = useUIStore.getState();
    if (imagePreview || (isMobile && isSidebarVisible) || useModalStore.getState().stack.length) return null;
    return chatId;
}

// OMP Web suppresses delivery on every device for an on-screen conversation.
// Report only the actual reader, never background subscriptions. Neither of
// these ephemeral IDs registers a device, subscribes to pushes or changes prefs.
function bindPresence() {
    const clientId = crypto.randomUUID();
    const deviceId = crypto.randomUUID();
    let seq = 0;
    let lastInput = Date.now();
    let reported: string | null = null;
    let timer: number | undefined;

    function report(sessionId: string | null, renew = false) {
        if (!renew && sessionId === reported) return;
        reported = sessionId;
        window.clearTimeout(timer);
        // Same 30 s heartbeat and 3 min idle limit as OMP Web; presence expires after 60 s.
        if (sessionId) timer = window.setTimeout(() => refresh(true), 30_000);
        void fetch('/api/notifications/presence', {
            method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ clientId, deviceId, sessionId, visible: !!sessionId, seq: ++seq }),
        }).catch(() => { /* An offline server will forget the previous report by TTL. */ });
    }

    function refresh(renew = false) {
        report(Date.now() - lastInput < 180_000 ? viewedChat() : null, renew);
    }
    function activity() {
        lastInput = Date.now();
        if (!reported) refresh();
    }
    function hide() { report(null); }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'focus', 'pageshow'];
    for (const name of events) window.addEventListener(name, activity, { passive: true });
    window.addEventListener('blur', hide);
    window.addEventListener('pagehide', hide);
    return {
        refresh,
        close() {
            hide();
            for (const name of events) window.removeEventListener(name, activity);
            window.removeEventListener('blur', hide);
            window.removeEventListener('pagehide', hide);
        },
    };
}

function revealChat(id: string) {
    const modals = useModalStore.getState();
    if (modals.stack.length) modals.clear();
    const ui = useUIStore.getState();
    if (ui.imagePreview) ui.setImagePreview(null);
    navigateToChat(id);
}

function onWorkerMessage({ data, ports }: MessageEvent) {
    if (data?.type === 'omp-current-session') ports[0].postMessage(useChatStore.getState().chatId);
    if (data?.type === 'omp-open-session') revealChat(data.sessionId);
}

const notices = new Map<string, Notification>();
const noticeTag = (id: string) => `omp:${id}`;
let registration: Promise<ServiceWorkerRegistration> | undefined;

function notificationsEnabled() {
    if (!useCompletionStore.getState().notifications || notificationPermission() !== 'granted') return false;
    return load(notifyKey) !== 'false';
}

async function notify(id: string, claim: string) {
    // Background timers and worker registration can outlive a read, a newer
    // answer or another tab turning notifications off. Storage events can lag.
    function current() {
        if (!notificationsEnabled() || viewedChat() === id) return false;
        const latest = readReceipts(useCompletionStore.getState().receipts).get(id);
        return latest?.unread && latest.notice === claim;
    }
    if (!current()) return;
    // Chat titles can contain the entire first prompt. Keep lock-screen text private.
    const title = 'OMP Chat · Ответ готов';
    const options = {
        icon: '/icon.png',
        body: 'Нажмите, чтобы открыть чат.', tag: noticeTag(id), silent: true, data: { sessionId: id, claim },
    };
    if (navigator.serviceWorker && 'showNotification' in ServiceWorkerRegistration.prototype) {
        try {
            registration ??= navigator.serviceWorker.register('/notification-worker.js')
                .then(() => navigator.serviceWorker.ready);
            const worker = await registration;
            if (!current()) return;
            const persistent = { ...options, actions: [{ action: 'open', title: 'Открыть' }] };
            await worker.showNotification(title, persistent);
            if (!current()) void dismissNotification(id, claim);
            return;
        } catch {
            // Some browsers allow page notifications but block service workers.
            registration = undefined;
            if (!current()) return;
        }
    }
    try {
        const notice = new Notification(title, options);
        notices.set(id, notice);
        notice.onclick = () => {
            window.focus();
            revealChat(id);
            notice.close();
        };
        notice.onclose = () => { if (notices.get(id) === notice) notices.delete(id); };
    } catch {
        // Some mobile browsers expose Notification but forbid its constructor.
        useCompletionStore.setState({ permission: 'unsupported', notifications: false });
        save(notifyKey, 'false');
    }
}

async function dismissNotification(id?: string, staleClaim?: string) {
    // The tab acknowledging the answer need not be the one that showed it.
    try {
        const worker = await (registration ?? navigator.serviceWorker?.getRegistration());
        const shown = await worker?.getNotifications(id ? { tag: noticeTag(id) } : undefined);
        if (!shown) return;
        const { notifications, receipts } = useCompletionStore.getState();
        for (const notice of shown) {
            const session = notice.data?.sessionId;
            if (!session || notice.tag !== noticeTag(session)) continue;
            if (staleClaim ? notice.data.claim === staleClaim : !notifications || !receipts.get(session)?.unread) notice.close();
        }
    } catch { /* Notification access may have been revoked. */ }
}

// A receipt is also a cross-tab claim. A tab without unlocked audio must not
// consume the sound on behalf of a tab that can actually play it.
function changeReceipt(id: string, update: (previous?: Receipt) => Receipt | undefined) {
    function apply() {
        const receipts = readReceipts(useCompletionStore.getState().receipts);
        const previous = receipts.get(id);
        const next = update(previous);
        if (!next) return;
        receipts.set(id, next);
        const cutoff = Date.now() - 60_000;
        for (const [key, record] of receipts) {
            if (!record.unread && record.time < cutoff) receipts.delete(key);
        }
        save(receiptsKey, JSON.stringify([...receipts]));
        useCompletionStore.setState({ receipts });
        if (previous?.unread && !next.unread) void dismissNotification(id);
    }
    if (navigator.locks) void navigator.locks.request(receiptsKey, apply);
    else apply();
}

export function reportCompletion(id: string, cursor: Update['web']) {
    const time = Date.now();
    const visible = viewedChat() === id;
    const enabled = notificationsEnabled();
    changeReceipt(id, previous => {
        if (cursor && previous?.cursor?.streamId === cursor.streamId && previous.cursor.sequence > cursor.sequence) return;
        const unread = !visible && viewedChat() !== id;
        if (previous && (cursor && previous.cursor
            ? previous.cursor.streamId === cursor.streamId && previous.cursor.sequence === cursor.sequence
            : time - previous.time < 1000)) {
            const played = previous.played || chime();
            if ((!previous.unread || unread) && previous.played === played) return;
            return { ...previous, unread: previous.unread && unread, played };
        }
        // Let a focused reader in another tab acknowledge the same event first.
        const notice = unread && enabled ? crypto.randomUUID() : undefined;
        if (notice) window.setTimeout(() => notify(id, notice), 180);
        return { time, cursor, unread, played: chime(), notice };
    });
}

export function bindCompletionSignals() {
    const presence = bindPresence();
    function acknowledge() {
        const id = viewedChat();
        if (!id || !useCompletionStore.getState().receipts.get(id)?.unread) return;
        changeReceipt(id, previous => previous?.unread ? { ...previous, unread: false } : undefined);
    }
    function viewChanged() {
        presence.refresh();
        acknowledge();
    }
    function focus() {
        if (useCompletionStore.getState().permission !== 'unsupported') {
            useCompletionStore.setState({ permission: notificationPermission() });
        }
        acknowledge();
    }
    function gesture(event: Event) {
        if (event.isTrusted && useCompletionStore.getState().sound) unlockAudio();
    }
    function sync(event: StorageEvent) {
        if (event.key === soundKey) useCompletionStore.setState({ sound: event.newValue !== 'false' });
        if (event.key === notifyKey || event.key === null) {
            useCompletionStore.setState({ notifications: event.newValue === 'true', requesting: false });
        }
        if (event.key === receiptsKey) {
            useCompletionStore.setState({ receipts: readReceipts() });
            acknowledge();
        }
    }
    const unsubscribe = useChatStore.subscribe((state, old) => {
        if (state.chatId !== old.chatId || state.loading !== old.loading || state.connectionError !== old.connectionError) {
            viewChanged();
        }
    });
    const modals = useModalStore.subscribe(viewChanged);
    const ui = useUIStore.subscribe(viewChanged);
    const closeRead = useCompletionStore.subscribe(({ receipts, notifications }, previous) => {
        for (const [id, notice] of notices) if (!notifications || !receipts.get(id)?.unread) notice.close();
        if (!notifications && previous.notifications) void dismissNotification();
    });
    viewChanged();
    navigator.serviceWorker?.addEventListener('message', onWorkerMessage);
    window.addEventListener('storage', sync);
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', viewChanged);
    const gestures = ['pointerdown', 'keydown', 'touchend'];
    for (const name of gestures) window.addEventListener(name, gesture, true);
    return () => {
        unsubscribe();
        modals();
        ui();
        presence.close();
        closeRead();
        navigator.serviceWorker?.removeEventListener('message', onWorkerMessage);
        window.removeEventListener('storage', sync);
        window.removeEventListener('focus', focus);
        document.removeEventListener('visibilitychange', viewChanged);
        for (const name of gestures) window.removeEventListener(name, gesture, true);
        void audio?.close();
        audio = undefined;
    };
}
