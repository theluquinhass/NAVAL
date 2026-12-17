import { PUSH_WORKER_URL } from './push.js'

/**
 * Registers the worker for the "Sem internet" page, even without push.
 * Production only: in development the pages come straight from Vite.
 */
export async function registerAppWorker(win = window, enabled = import.meta.env.PROD) {
    if (!enabled || !('serviceWorker' in win.navigator)) return
    try {
        await win.navigator.serviceWorker.register(PUSH_WORKER_URL, { scope: '/' })
    } catch {
        // The app works without it; only the offline page is missing.
    }
}
