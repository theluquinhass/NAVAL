const REMINDED_PREFIX = 'naval-reminded:'

// True once the owner opened the WhatsApp reminder for this appointment in this browser.
export function wasReminded(appointmentId) {
    try {
        return window.localStorage.getItem(`${REMINDED_PREFIX}${appointmentId}`) === '1'
    } catch {
        return false
    }
}

export function markReminded(appointmentId) {
    try {
        window.localStorage.setItem(`${REMINDED_PREFIX}${appointmentId}`, '1')
    } catch {
        // Storage may be unavailable; the reminder link still works.
    }
}
