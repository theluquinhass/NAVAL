import { isAndroid, isInAppBrowser, isIos, isStandalone } from './device.js'

const INSTALLED_KEY = 'naval:app-installed'
const DISMISSED_KEY = 'naval:install-dismissed-at'
export const DISMISS_MS = 30 * 24 * 60 * 60 * 1000

// Chrome offers the install once per page load, possibly before React renders.
let installEvent = null
const listeners = new Set()

function emit() {
    listeners.forEach((listener) => listener())
}

function readKey(key) {
    try {
        return window.localStorage.getItem(key)
    } catch {
        return null
    }
}

function writeKey(key, value) {
    try {
        if (value === null) window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, value)
    } catch {
        // Private mode: the invitation simply comes back next time.
    }
}

function markInstalled() {
    installEvent = null
    writeKey(INSTALLED_KEY, '1')
    emit()
}

/**
 * Call once, as early as possible. The app is for the owner: on the public
 * booking page the customer gets no install offer, and a shortcut made there
 * opens that page instead of the owner's login.
 */
export function startInstallCapture(win = window) {
    const onBookingPage = win.location.pathname.startsWith('/book/')
    if (onBookingPage) {
        win.document.querySelectorAll('link[rel="manifest"], meta[name^="apple-mobile-web-app-"]').forEach((node) => node.remove())
    }
    win.addEventListener('beforeinstallprompt', (event) => {
        if (onBookingPage) {
            event.preventDefault()
            return
        }
        // Computers keep the browser's own install button.
        if (!isAndroid(win.navigator)) return
        event.preventDefault()
        installEvent = event
        // Chrome only offers it when the app is not installed (anymore).
        writeKey(INSTALLED_KEY, null)
        emit()
    })
    win.addEventListener('appinstalled', markInstalled)
}

export function subscribeInstall(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

/**
 * How this device installs the app:
 * - 'prompt': Chrome's own install dialog;
 * - 'android' | 'ios': step by step in the browser menu;
 * - 'in-app': must first open in the real browser;
 * - 'installed': nothing to do; null: not a phone.
 */
export function installMode(win = window) {
    if (isStandalone(win)) return 'installed'
    if (installEvent) return 'prompt'
    const ios = isIos(win.navigator)
    if (!ios && !isAndroid(win.navigator)) return null
    if (isInAppBrowser(win.navigator)) return 'in-app'
    if (ios) return 'ios'
    return readKey(INSTALLED_KEY) === '1' ? 'installed' : 'android'
}

/** Opens Chrome's dialog. True when the owner accepted. */
export async function promptInstall() {
    const event = installEvent
    if (!event) return false
    installEvent = null // The event works only once.
    try {
        await event.prompt()
        const { outcome } = await event.userChoice
        if (outcome !== 'accepted') return false
        markInstalled()
        return true
    } finally {
        emit()
    }
}

export function wasInstallDismissed(now = Date.now()) {
    const dismissedAt = Number(readKey(DISMISSED_KEY))
    return dismissedAt > 0 && now - dismissedAt < DISMISS_MS
}

export function dismissInstall(now = Date.now()) {
    writeKey(DISMISSED_KEY, String(now))
}
