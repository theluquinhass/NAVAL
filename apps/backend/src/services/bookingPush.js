import { getPushConfig } from '../config/push.js'
import { listPushDevices, removePushDevices } from './notificationStore.js'
import { sendPush } from './pushSender.js'

const TIME_ZONE = 'America/Fortaleza'
export const BOOKING_PUSH_URL = '/dashboard/agenda'

function part(date, options) {
    return new Intl.DateTimeFormat('pt-BR', { timeZone: TIME_ZONE, ...options }).format(date)
}

/**
 * Text of the "new booking" push. No customer name: the notification shows
 * on a locked phone screen, so it carries only the service and the time.
 */
export function buildBookingPush({ serviceName, startsAt }) {
    const date = new Date(startsAt)
    const when = `${part(date, { weekday: 'short' })}, ${part(date, { day: '2-digit', month: '2-digit' })} às ${part(date, { hour: '2-digit', minute: '2-digit' })}`
    // No tag: two bookings for the same slot (one canceled, a new one) must
    // each show their own notification instead of silently replacing it.
    return {
        title: 'Novo agendamento',
        body: [serviceName, when].filter(Boolean).join(' · '),
        url: BOOKING_PUSH_URL
    }
}

/**
 * Sends the message to every device of the barbershop and removes the ones
 * that unsubscribed. Never throws.
 * @returns {Promise<{ sent: number, removed: number, failed: number }|'not_configured'>}
 */
export async function pushToBarbershop(barbershopId, message) {
    const config = getPushConfig()
    if (!config) return 'not_configured'
    const result = { sent: 0, removed: 0, failed: 0 }
    try {
        const devices = await listPushDevices(barbershopId)
        const outcomes = await Promise.allSettled(devices.map((device) => sendPush(config, device, message)))
        const gone = []
        outcomes.forEach((outcome, index) => {
            if (outcome.status === 'fulfilled' && outcome.value === 'sent') result.sent += 1
            else if (outcome.status === 'fulfilled') gone.push(devices[index].endpoint)
            else {
                result.failed += 1
                console.error('[push] envio falhou', outcome.reason?.message, outcome.reason?.cause?.status ?? '')
            }
        })
        if (gone.length) {
            await removePushDevices(gone)
            result.removed = gone.length
        }
    } catch (error) {
        console.error('[push] aviso de agendamento falhou', error.message)
        result.failed += 1
    }
    return result
}

/** Push about a booking made through the public link. Never throws. */
export async function notifyNewPublicBookingPush({ barbershopId, serviceName, startsAt }) {
    try {
        return await pushToBarbershop(barbershopId, buildBookingPush({ serviceName, startsAt }))
    } catch (error) {
        console.error('[push] aviso de agendamento falhou', error.message)
        return { sent: 0, removed: 0, failed: 1 }
    }
}
