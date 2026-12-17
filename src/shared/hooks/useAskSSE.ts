import { errorText, request, type Update } from '@/shared/services/omp';
import { endAsk, receiveAsk } from '@/shared/store/ask.store';

type Channel = { kind: 'session'; sessionId: string } | { kind: 'running' };
let source: EventSource | null = null;
let connectionId: string | undefined;
let serial = 0;
type Observer = { receive: (event: Update) => void; fail: (message: string) => void };
type Subscription = {
    id: string;
    channel: Channel;
    observers: Set<Observer>;
    listener: (event: MessageEvent) => void;
};
const subscriptions = new Map<string, Subscription>();

function fail(sub: Subscription, message: string) {
    if (sub.channel.kind === 'session') endAsk(sub.channel.sessionId);
    for (const observer of sub.observers) observer.fail(message);
}

function register(sub: Subscription) {
    const current = connectionId;
    if (!current) return;
    void request('events', 'POST', { connectionId: current, subscribe: { id: sub.id, channel: sub.channel } })
        .catch(error => {
            if (current === connectionId) fail(sub, errorText(error));
        });
}

// One connection per tab. OMP issues a new connectionId on every reconnect.
function connect() {
    const stream = new EventSource('/api/events');
    stream.addEventListener('mux', event => {
        const frame = JSON.parse(event.data);
        if (frame.type === 'hello') {
            connectionId = frame.connectionId;
            for (const sub of subscriptions.values()) register(sub);
        } else if (frame.type === 'refused' || frame.type === 'end') {
            for (const sub of subscriptions.values()) {
                if (sub.id === frame.sub) fail(sub, 'OMP закрыл поток событий. Подключитесь заново.');
            }
        }
    });
    stream.onerror = () => {
        connectionId = undefined;
        for (const sub of subscriptions.values()) fail(sub, 'Нет соединения с OMP Web.');
    };
    return stream;
}

export function subscribeEvents(channel: Channel, receive: (event: Update) => void, fail: (message: string) => void) {
    const stream = source ??= connect();
    // The selected chat and sidebar share a wire subscription. Handle requests
    // here, before transcript cursor deduplication, even in a background chat.
    const key = channel.kind === 'running' ? 'running' : `session:${channel.sessionId}`;
    const observer = { receive, fail };
    let sub = subscriptions.get(key);
    if (!sub) {
        const id = `s${++serial}`;
        const observers = new Set<Observer>();
        const listener = (event: MessageEvent) => {
            const update = JSON.parse(event.data);
            if (channel.kind === 'session') {
                if (update.type === 'ui_request') return receiveAsk(channel.sessionId, update);
                if (update.type === 'ui_end') return endAsk(channel.sessionId, update.id);
                if (update.type === 'agent_end' && update.isTerminal !== false) endAsk(channel.sessionId);
            }
            for (const target of observers) target.receive(update);
        };
        sub = { id, channel, observers, listener };
        subscriptions.set(key, sub);
        stream.addEventListener(id, listener);
        register(sub);
    }
    const { id, observers, listener } = sub;
    observers.add(observer);
    return () => {
        if (!observers.delete(observer) || observers.size) return;
        subscriptions.delete(key);
        if (channel.kind === 'session') endAsk(channel.sessionId);
        stream.removeEventListener(id, listener);
        if (!subscriptions.size) {
            stream.close();
            source = null;
            connectionId = undefined;
        } else if (connectionId) {
            void request('events', 'POST', { connectionId, unsubscribe: id })
                .catch(error => console.warn('OMP: не удалось отключить канал', errorText(error)));
        }
    };
}
