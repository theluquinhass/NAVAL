// After a deploy, a tab opened before it may ask for lazy chunks that no
// longer exist. Reloading once fetches the new index.html and its chunks.

export const CHUNK_RELOAD_KEY = 'naval:chunk-reload-at'
// A second failure within this window means reloading did not help: stop.
const RELOAD_GUARD_MS = 60_000

const CHUNK_ERROR_PATTERNS = [
    /Failed to fetch dynamically imported module/i,
    /Importing a module script failed/i,
    /error loading dynamically imported module/i,
    /Loading (CSS )?chunk [\w-]+ failed/i,
    // Vite: the stylesheet of a page is gone (it is asked for before the script).
    /Unable to preload CSS/i
]

export function isChunkLoadError(error) {
    if (!error) return false
    if (error.name === 'ChunkLoadError') return true
    const message = typeof error.message === 'string' ? error.message : ''
    return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message))
}

function readLastReload(storage) {
    try {
        return Number(storage?.getItem(CHUNK_RELOAD_KEY)) || 0
    } catch {
        return 0
    }
}

function writeLastReload(storage, now) {
    try {
        storage?.setItem(CHUNK_RELOAD_KEY, String(now))
        return true
    } catch {
        return false
    }
}

function defaultStorage() {
    try {
        return window.sessionStorage
    } catch {
        return null
    }
}

/**
 * Reloads the page once for a stale-chunk error. Returns true when a reload
 * was triggered; false when the error is unrelated, a reload already happened
 * recently, or sessionStorage is unavailable (no guard means no auto-reload).
 */
export function reloadOnceForChunkError(error, {
    storage = defaultStorage(),
    now = Date.now(),
    reload = () => window.location.reload()
} = {}) {
    if (!isChunkLoadError(error)) return false
    if (now - readLastReload(storage) < RELOAD_GUARD_MS) return false
    if (!writeLastReload(storage, now)) return false
    reload()
    return true
}
