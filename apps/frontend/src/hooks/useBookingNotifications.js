import { useCallback, useEffect, useRef, useState } from 'react'
import { useToast } from '../components/ui/feedbackContext.js'
import { getNewBookings, getNotificationSettings } from '../services/notificationApi.js'
import { TIME_ZONE } from '../utils/dashboard.js'
import { playNotificationSound } from '../utils/notificationSound.js'

export const BOOKING_POLL_INTERVAL_MS = 30_000
// Fired on window when a booking arrives (the Agenda reloads on it).
export const NEW_BOOKING_EVENT = 'naval:new-booking'
// Fired on window when the owner saves the notification settings.
export const NOTIFICATION_SETTINGS_EVENT = 'naval:notification-settings'
const MAX_NOTICES_PER_CHECK = 3

function formatWhen(iso) {
    const date = new Date(iso)
    const part = (options) => new Intl.DateTimeFormat('pt-BR', { timeZone: TIME_ZONE, ...options }).format(date)
    return `${part({ weekday: 'short' })}, ${part({ day: '2-digit', month: '2-digit' })} às ${part({ hour: '2-digit', minute: '2-digit' })}`
}

export function bookingNotice(booking) {
    return ['Novo agendamento: ' + booking.customerName, booking.serviceName, formatWhen(booking.startsAt)]
        .filter(Boolean)
        .join(' · ')
}

/**
 * Polls for bookings made through the public link while the dashboard is
 * open (and the tab visible). Each new one shows a notice, plays the sound
 * (if on) and counts as unseen until the owner opens the Agenda.
 */
export function useBookingNotifications() {
    const notify = useToast()
    const [unseen, setUnseen] = useState(0)
    const soundRef = useRef(true)
    const notifyRef = useRef(notify)

    useEffect(() => { notifyRef.current = notify }, [notify])

    useEffect(() => {
        let active = true
        getNotificationSettings()
            .then((settings) => { if (active) soundRef.current = settings?.sound !== false })
            .catch(() => { /* Keep the default (sound on). */ })
        function onSettings(event) { soundRef.current = event.detail?.sound !== false }
        window.addEventListener(NOTIFICATION_SETTINGS_EVENT, onSettings)
        return () => {
            active = false
            window.removeEventListener(NOTIFICATION_SETTINGS_EVENT, onSettings)
        }
    }, [])

    useEffect(() => {
        let active = true
        let timer = null
        let since = null
        let inFlight = false
        const seen = new Set()

        async function check() {
            if (document.visibilityState === 'hidden') return schedule()
            inFlight = true
            let fetchRest = false
            try {
                const result = await getNewBookings(since)
                if (!active) return
                since = result.now ?? since
                const fresh = (result.bookings ?? []).filter((booking) => !seen.has(booking.id))
                fresh.forEach((booking) => seen.add(booking.id))
                if (fresh.length > 0) {
                    setUnseen((count) => count + fresh.length)
                    fresh.slice(-MAX_NOTICES_PER_CHECK).forEach((booking) => notifyRef.current(bookingNotice(booking)))
                    if (soundRef.current) playNotificationSound()
                    window.dispatchEvent(new CustomEvent(NEW_BOOKING_EVENT, { detail: fresh }))
                }
                // The server cut the list and resumes from its last booking:
                // fetch the rest now instead of waiting for the next round.
                fetchRest = Boolean(result.hasMore)
            } catch {
                // Offline or API down: try again on the next round.
            } finally {
                inFlight = false
            }
            if (fetchRest) return check()
            schedule()
        }

        function schedule() {
            if (active) timer = setTimeout(check, BOOKING_POLL_INTERVAL_MS)
        }

        function onVisible() {
            // A request already running reschedules itself: starting another
            // would leave two polling chains (and more on every tab switch).
            if (document.visibilityState !== 'visible' || since === null || inFlight) return
            clearTimeout(timer)
            check()
        }

        check()
        document.addEventListener('visibilitychange', onVisible)
        return () => {
            active = false
            clearTimeout(timer)
            document.removeEventListener('visibilitychange', onVisible)
        }
    }, [])

    const clearUnseen = useCallback(() => setUnseen(0), [])
    return { unseen, clearUnseen }
}
