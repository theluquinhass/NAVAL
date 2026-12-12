import { deletePushSubscription, getPushPublicKey, savePushSubscription } from '../services/notificationApi.js'

// Web Push on the owner's device. The service worker (/sw.js) only shows
// notifications: it never caches, so the "new version" reload keeps working.
export const PUSH_WORKER_URL = '/sw.js'

function isIos(nav = navigator) {
    return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
}

function isStandalone(win = window) {
    return Boolean(win.matchMedia?.('(display-mode: standalone)').matches || win.navigator?.standalone)
}

/**
 * What this browser can do:
 * - 'ready': push works here;
 * - 'ios-install': iPhone/iPad, only works after "Adicionar à Tela de Início";
 * - 'unsupported': this browser cannot receive push.
 */
export function pushSupport(win = window) {
    const nav = win.navigator
    const capable = 'serviceWorker' in nav && 'PushManager' in win && 'Notification' in win
    if (isIos(nav) && !isStandalone(win)) return 'ios-install'
    return capable ? 'ready' : 'unsupported'
}

/** 'default' | 'granted' | 'denied', or null when the browser has no notifications. */
export function notificationPermission(win = window) {
    return 'Notification' in win ? win.Notification.permission : null
}

export function urlBase64ToUint8Array(value) {
    const padded = `${value}${'='.repeat((4 - (value.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/')
    const raw = atob(padded)
    return Uint8Array.from(raw, (char) => char.charCodeAt(0))
}

/** This device's current subscription, or null. */
export async function currentPushSubscription(win = window) {
    if (pushSupport(win) !== 'ready') return null
    const registration = await win.navigator.serviceWorker.getRegistration('/')
    return (await registration?.pushManager.getSubscription()) ?? null
}

function sameKey(subscription, publicKey) {
    const current = subscription?.options?.applicationServerKey
    if (!current) return true
    const expected = urlBase64ToUint8Array(publicKey)
    const bytes = new Uint8Array(current)
    return bytes.length === expected.length && bytes.every((byte, index) => byte === expected[index])
}

/**
 * Asks permission, subscribes this device and saves it on the server.
 * A subscription made with another server key is replaced. If the server
 * cannot save it, the browser subscription is undone (never "on" only here).
 * Errors: PUSH_DENIED (permission refused), PUSH_NOT_CONFIGURED (server off),
 * or the API error.
 */
export async function enablePush(win = window) {
    const permission = await win.Notification.requestPermission()
    if (permission !== 'granted') throw new Error('PUSH_DENIED')
    const publicKey = await getPushPublicKey()
    if (!publicKey) throw new Error('PUSH_NOT_CONFIGURED')

    await win.navigator.serviceWorker.register(PUSH_WORKER_URL, { scope: '/' })
    const registration = await win.navigator.serviceWorker.ready
    let subscription = await registration.pushManager.getSubscription()
    if (subscription && !sameKey(subscription, publicKey)) {
        await subscription.unsubscribe()
        subscription = null
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) })
    try {
        await savePushSubscription(subscription.toJSON())
    } catch (error) {
        await subscription.unsubscribe().catch(() => {})
        throw error
    }
    return subscription
}

/**
 * Saves this browser's subscription again (the server may have lost it: a
 * failed save, another account on the same browser, the 10-device limit).
 * Returns the subscription, or null when this device is not subscribed.
 */
export async function syncPushSubscription(win = window) {
    const subscription = await currentPushSubscription(win)
    if (subscription) await savePushSubscription(subscription.toJSON())
    return subscription
}

/**
 * Turns push off on this device: removed on the server (best effort, e.g.
 * on logout) and always in the browser.
 */
export async function disablePush(win = window, { quiet = false } = {}) {
    const subscription = await currentPushSubscription(win)
    if (!subscription) return
    try {
        await deletePushSubscription(subscription.endpoint)
    } catch (error) {
        if (!quiet) throw error
    }
    await subscription.unsubscribe()
}

const LOGOUT_WAIT_MS = 3000

/** On logout: this device stops receiving the account's bookings. Never throws. */
export async function disablePushOnLogout(win = window) {
    try {
        await Promise.race([
            disablePush(win, { quiet: true }),
            new Promise((resolve) => setTimeout(resolve, LOGOUT_WAIT_MS))
        ])
    } catch {
        // Logging out must never fail because of notifications.
    }
}
