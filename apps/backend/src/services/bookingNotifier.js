import { getAppOrigin, getEmailConfig } from '../config/email.js'
import { buildBookingEmail } from './bookingEmail.js'
import { getBookingEmailTarget } from './notificationStore.js'
import { sendEmail } from './resendClient.js'
import { notifyNewPublicBookingPush } from './bookingPush.js'

/**
 * Tells the owner about a booking made through the public link: e-mail and
 * push on the owner's devices, side by side (one failing never stops the
 * other). Called after the booking is saved and never throws: a failed notice
 * must not affect the customer. Returns what happened to the e-mail.
 * @returns {Promise<'sent'|'not_configured'|'no_target'|'disabled'|'failed'>}
 */
export async function notifyNewPublicBooking(booking) {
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
