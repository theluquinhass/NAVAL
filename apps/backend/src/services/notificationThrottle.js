// Fixed-window quota per key (here: per barbershop), kept in memory. It caps how
// many e-mails/push notices one barbershop's owner can receive from the public
// booking link: the name typed by the person who books is shown in them, so
// without a cap anyone could flood an owner's inbox from NAVAL's own sender.
// Blocked calls do not extend the window, so an attacker cannot keep the owner
// without notices past the end of it. The dashboard polls for new bookings, so
// a skipped notice never hides a booking.

const DEFAULT_MAX_KEYS = 5_000

/**
 * @param {{ windowMs: number, max: number, maxKeys?: number, now?: () => number }} options
 */
export function createNotificationThrottle({ windowMs, max, maxKeys = DEFAULT_MAX_KEYS, now = Date.now }) {
    const windows = new Map()

    function allow(key) {
        const currentTime = now()
        const previous = windows.get(key)
        if (previous && previous.resetAt > currentTime) {
            if (previous.count >= max) return false
            windows.set(key, { count: previous.count + 1, resetAt: previous.resetAt })
            return true
        }

        windows.delete(key)
        windows.set(key, { count: 1, resetAt: currentTime + windowMs })
        // Map keeps insertion order: drop the oldest keys past the limit.
        while (windows.size > maxKeys) windows.delete(windows.keys().next().value)
        return true
    }

    return {
        allow,
        reset: () => windows.clear(),
        size: () => windows.size
    }
}
