import { getAppOrigin, getEmailConfig } from '../config/email.js'
import { addDays } from './billingRules.js'
import { hasProcessedEvent, listTrialsEndingBetween, recordEvent } from './billingStore.js'
import { getOwnerContact } from './notificationStore.js'
import { sendEmail } from './resendClient.js'
import { buildTrialEndingEmail } from './trialEmail.js'

const TIME_ZONE = 'America/Fortaleza'
const DAY_MS = 24 * 60 * 60 * 1000
// The owner is told once, at most this many days before the last free day.
export const TRIAL_REMINDER_DAYS = 3
export const TRIAL_REMINDER_EVENT = 'NAVAL_TRIAL_ENDING_REMINDER'

/** One reminder per trial: a new trial (another last day) gets its own. */
export function trialReminderEventId(barbershopId, lastFreeDay) {
    return `naval-trial-ending:${barbershopId}:${lastFreeDay}`
}

function fortalezaToday(now) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now)
}

function daysBetween(fromDay, toDay) {
    return Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / DAY_MS)
}

async function remindOne(config, trial, today) {
    const eventId = trialReminderEventId(trial.barbershop_id, trial.current_period_end)
    if (await hasProcessedEvent(eventId)) return 'already_sent'
    const owner = await getOwnerContact(trial.barbershop_id)
    if (!owner) return 'no_target'

    const email = buildTrialEndingEmail({
        barbershopName: owner.barbershopName,
        lastFreeDay: trial.current_period_end,
        daysLeft: daysBetween(today, trial.current_period_end),
        appOrigin: getAppOrigin()
    })
    // Same key on every run: if recordEvent fails, or two runs overlap, Resend
    // does not send the reminder twice.
    await sendEmail(config, { to: owner.email, ...email, idempotencyKey: eventId })
    await recordEvent({ id: eventId, event: TRIAL_REMINDER_EVENT, barbershopId: trial.barbershop_id })
    return 'sent'
}

/**
 * E-mails each owner whose free trial ends within TRIAL_REMINDER_DAYS, once
 * per trial. Safe to run often (the server runs it every hour). Never throws:
 * a failed e-mail is logged and tried again on the next run.
 * @returns {Promise<{ sent: number, failed: number }>}
 */
export async function sendTrialEndingReminders(now = new Date()) {
    const result = { sent: 0, failed: 0 }
    const config = getEmailConfig()
    if (!config) return result

    const today = fortalezaToday(now)
    let trials
    try {
        trials = await listTrialsEndingBetween(today, addDays(today, TRIAL_REMINDER_DAYS))
    } catch (error) {
        console.error('[trial-reminder] não foi possível listar os testes', error.message)
        return result
    }

    for (const trial of trials) {
        try {
            if (await remindOne(config, trial, today) === 'sent') result.sent += 1
        } catch (error) {
            result.failed += 1
            console.error('[trial-reminder] aviso não enviado', trial.barbershop_id, error.message, error.cause?.status ?? error.cause?.code ?? '')
        }
    }
    return result
}
