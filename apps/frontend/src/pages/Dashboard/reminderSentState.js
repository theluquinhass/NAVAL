const REMINDED_PREFIX = 'naval-reminded:'
// Reminders are for tomorrow's appointments; older marks are never read again.
const KEEP_MS = 3 * 24 * 60 * 60 * 1000

function storage() {
    try {
        return window.localStorage
    } catch {
        return null
    }
}

// Removes marks older than KEEP_MS (and the old '1' marks, which have no date).
function pruneOld(store, now) {
    const stale = []
    for (let index = 0; index < store.length; index += 1) {
        const key = store.key(index)
        if (!key?.startsWith(REMINDED_PREFIX)) continue
        const markedAt = Number(store.getItem(key))
        if (!Number.isFinite(markedAt) || markedAt <= 1 || now - markedAt > KEEP_MS) stale.push(key)
    }
    stale.forEach((key) => store.removeItem(key))
}

// True once the owner opened the WhatsApp reminder for this appointment in this browser.
export function wasReminded(appointmentId) {
    try {
        return storage()?.getItem(`${REMINDED_PREFIX}${appointmentId}`) != null
    } catch {
        return false
    }
}

export function markReminded(appointmentId, now = Date.now()) {
    try {
        const store = storage()
        if (!store) return
        pruneOld(store, now)
        store.setItem(`${REMINDED_PREFIX}${appointmentId}`, String(now))
    } catch {
        // Storage may be unavailable or full; the reminder link still works.
    }
}
