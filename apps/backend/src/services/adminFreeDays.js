import { dropUnpaidSubscription, postponeSubscriptionCharges, settleStaleCheckout } from './billingService.js'
import { applyFreeDays, planFreeDays } from './adminStore.js'
import { withBarbershopLock } from './adminLocks.js'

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
export function grantFreeDays(barbershopId, days) {
    return withBarbershopLock(barbershopId, () => grant(barbershopId, days))
}

async function grant(barbershopId, days) {
    let { current, plan } = await planFreeDays(barbershopId, days)
    // An expired card checkout may have been finished (webhook lost): its
    // subscription must be linked first, or it would charge during the days.
    // Once forgotten ('cleared'), the row changed: plan again on the fresh one.
    const settled = await settleStaleCheckout(barbershopId, current)
    if (settled === 'linked') throw new Error('FREE_DAYS_CARD_LINKED')
    if (settled === 'cleared') ({ current, plan } = await planFreeDays(barbershopId, days))

    let postponed = null
    if (plan.postponeCharges) postponed = await postponeSubscriptionCharges(current.asaas_subscription_id, days)
    if (plan.dropSubscription) await dropUnpaidSubscription(current.asaas_subscription_id, current)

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
