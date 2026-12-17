// NAVAL service worker: push notifications and the "Sem internet" page. That
// page is the only thing cached: the app and the API always come from the
// network, so they are never served stale.
const DEFAULT_URL = '/dashboard/agenda'
const OFFLINE_URL = '/offline.html'
// Change the number when offline.html changes.
const OFFLINE_CACHE = 'naval-offline-1'

async function saveOfflinePage() {
    try {
        const cache = await self.caches.open(OFFLINE_CACHE)
        await cache.add(new Request(OFFLINE_URL, { cache: 'reload' }))
    } catch {
        // Push must keep working even if this page cannot be stored.
    }
}

async function activateWorker() {
    const names = await self.caches.keys()
    await Promise.all(names.filter((name) => name.startsWith('naval-offline-') && name !== OFFLINE_CACHE).map((name) => self.caches.delete(name)))
    // Pages start downloading without waiting for this worker to wake up.
    await self.registration.navigationPreload?.enable().catch(() => {})
    await self.clients.claim()
}

async function openPage(event) {
    try {
        return (await event.preloadResponse) || (await fetch(event.request))
    } catch {
        return (await self.caches.match(OFFLINE_URL)) || Response.error()
    }
}

self.addEventListener('install', (event) => {
    self.skipWaiting()
    event.waitUntil(saveOfflinePage())
})
self.addEventListener('activate', (event) => event.waitUntil(activateWorker()))
self.addEventListener('fetch', (event) => {
    if (event.request.mode === 'navigate') event.respondWith(openPage(event))
})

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
