import { dropUnpaidSubscription, postponeSubscriptionCharges } from './billingService.js'
import { applyFreeDays, planFreeDays } from './adminStore.js'

// One grant at a time per barbershop (a double click would move charges twice).
const inProgress = new Set()

/**
 * Gives a barbershop `days` free days (admin; e.g. a referral reward).
 *
 * Paying subscriber: charges are postponed in Asaas, then the row is saved only
 * if unchanged; if it changed (a webhook arrived), Asaas is put back
 * (FREE_DAYS_ROW_CHANGED: try again). Turning a row into a trial drops its
 * Asaas subscription first (refused if a charge was already paid).
 * Errors: FREE_DAYS_* codes, ADMIN_FREE_DAYS_PARTIAL when Asaas changed and
 * could not be put back (check Asaas before trying again).
 */
export async function grantFreeDays(barbershopId, days) {
    if (inProgress.has(barbershopId)) throw new Error('FREE_DAYS_IN_PROGRESS')
    inProgress.add(barbershopId)
    try {
        await grant(barbershopId, days)
    } finally {
        inProgress.delete(barbershopId)
    }
}

async function grant(barbershopId, days) {
    const { current, plan } = await planFreeDays(barbershopId, days)

    let postponed = null
    if (plan.postponeCharges) postponed = await postponeSubscriptionCharges(current.asaas_subscription_id, days)
    if (plan.dropSubscription) await dropUnpaidSubscription(current.asaas_subscription_id)

    try {
        await applyFreeDays(barbershopId, current, plan, days)
    } catch (error) {
        // A dropped subscription cannot be restored; postponed charges can.
        if (plan.dropSubscription) throw new Error('ADMIN_FREE_DAYS_PARTIAL', { cause: error })
        if (postponed) {
            const undoFailures = await postponed.undo()
            if (undoFailures.length) throw new Error('ADMIN_FREE_DAYS_PARTIAL', { cause: error })
        }
        throw error
    }
}
