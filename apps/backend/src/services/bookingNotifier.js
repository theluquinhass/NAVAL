import { getAppOrigin, getEmailConfig } from '../config/email.js'
import { buildBookingEmail } from './bookingEmail.js'
import { getBookingEmailTarget } from './notificationStore.js'
import { sendEmail } from './resendClient.js'

/**
 * E-mails the owner about a booking made through the public link. Called
 * after the booking is saved and never throws: a failed notice must not
 * affect the customer. Returns what happened (for logs and tests).
 * @returns {Promise<'sent'|'not_configured'|'no_target'|'disabled'|'failed'>}
 */
export async function notifyNewPublicBooking({ barbershopId, customerName, customerPhone, serviceName, startsAt }) {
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
