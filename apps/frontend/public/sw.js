// NAVAL service worker: only push notifications. There is no fetch handler
// and no cache, so new versions of the app and the API are never served stale.
const DEFAULT_URL = '/dashboard/agenda'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

function readPayload(event) {
    try {
        return event.data ? event.data.json() : {}
    } catch {
        return { body: event.data ? event.data.text() : '' }
    }
}

self.addEventListener('push', (event) => {
    const data = readPayload(event)
    // Only paths of this app: a message can never send the owner elsewhere.
    const url = typeof data.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//') ? data.url : DEFAULT_URL
    event.waitUntil(self.registration.showNotification(data.title || 'NAVAL', {
        body: data.body || '',
        icon: '/icons/icon-192.png',
        tag: data.tag || undefined,
        data: { url }
    }))
})

self.addEventListener('notificationclick', (event) => {
    event.notification.close()
    const target = new URL(event.notification.data?.url || DEFAULT_URL, self.location.origin).href
    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        const open = windows.find((client) => new URL(client.url).origin === self.location.origin)
        if (open) {
            await open.focus()
            if ('navigate' in open) await open.navigate(target).catch(() => {})
            return
        }
        await self.clients.openWindow(target)
    })())
})
