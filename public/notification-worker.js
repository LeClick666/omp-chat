// An SPA can change chats without a page load, so WindowClient.url can be stale.
function currentChat(client) {
    return new Promise(resolve => {
        const { port1, port2 } = new MessageChannel();
        // A frozen tab, or one still loading the app, may not answer.
        const timer = setTimeout(() => finish(null), 400);
        function finish(result) {
            clearTimeout(timer);
            port1.close();
            resolve(result);
        }
        port1.onmessage = event => finish({ client, sessionId: event.data });
        client.postMessage({ type: 'omp-current-session' }, [port2]);
    });
}

async function openChat(sessionId) {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // matchAll returns the most recently focused window first.
    const tabs = (await Promise.all(windows.map(currentChat))).filter(Boolean);
    const tab = tabs.find(item => item.sessionId === sessionId) ?? tabs[0];
    if (tab) {
        try {
            await tab.client.focus();
            tab.client.postMessage({ type: 'omp-open-session', sessionId });
            return;
        } catch {
            // The chosen tab can close between the lookup and focus().
        }
    }
    await self.clients.openWindow(`/c/${encodeURIComponent(sessionId)}`);
}

self.addEventListener('notificationclick', event => {
    const sessionId = event.notification.data?.sessionId;
    event.notification.close();
    if (sessionId) event.waitUntil(openChat(sessionId));
});
