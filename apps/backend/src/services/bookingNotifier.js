import { getAppOrigin, getEmailConfig } from '../config/email.js'
import { buildBookingEmail } from './bookingEmail.js'
import { getBookingEmailTarget } from './notificationStore.js'
import { sendEmail } from './resendClient.js'
import { notifyNewPublicBookingPush } from './bookingPush.js'
import { createNotificationThrottle } from './notificationThrottle.js'

// The person who books chooses the name shown in the notice, and the database
// lets a barbershop take up to 20 link bookings every 10 minutes. Without this
// cap one script could send the owner ~120 e-mails an hour from NAVAL's own
// sender. Real shops get a handful of bookings an hour; the dashboard polls for
// the rest, so a skipped notice never hides a booking.
const NOTICES_PER_HOUR = 10
const noticeThrottle = createNotificationThrottle({ windowMs: 60 * 60_000, max: NOTICES_PER_HOUR })

/** Clears the per-barbershop notice quota (tests). */
export function resetBookingNoticeThrottle() {
    noticeThrottle.reset()
}

/**
 * Tells the owner about a booking made through the public link: e-mail and
 * push on the owner's devices, side by side (one failing never stops the
 * other). Called after the booking is saved and never throws: a failed notice
 * must not affect the customer. Returns what happened to the e-mail;
 * 'throttled' means the barbershop already used its hourly quota of notices.
 * @returns {Promise<'sent'|'not_configured'|'no_target'|'disabled'|'failed'|'throttled'>}
 */
export async function notifyNewPublicBooking(booking) {
    if (!noticeThrottle.allow(booking.barbershopId)) return 'throttled'

    const [email] = await Promise.all([
        emailNewPublicBooking(booking),
        notifyNewPublicBookingPush(booking)
    ])
    return email
}

async function emailNewPublicBooking({ barbershopId, customerName, customerPhone, serviceName, startsAt }) {
    try {
        const config = getEmailConfig()
        if (!config) return 'not_configured'
        const target = await getBookingEmailTarget(barbershopId)
        if (!target) return 'no_target'
        if (!target.enabled) return 'disabled'

        const email = buildBookingEmail({
            barbershopName: target.barbershopName,
            customerName,
            customerPhone,
            serviceName,
            startsAt,
            appOrigin: getAppOrigin()
        })
        await sendEmail(config, { to: target.email, ...email })
        return 'sent'
    } catch (error) {
        console.error('[notify] booking e-mail failed', error.message, error.cause?.status ?? error.cause?.code ?? '')
        return 'failed'
    }
}
