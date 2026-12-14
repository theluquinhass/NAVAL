import { forgiveDueCharges, sendForgivenContractConfirmation, stopRemoteSubscription } from './billingService.js'
import { applyStatusChange, planStatusChange } from './adminStore.js'
import { withBarbershopLock } from './adminLocks.js'

// Rows where "Marcar ativa" means "forgive what is owed" (the admin panel
// warns about it for the same statuses).
const FORGIVING_STATUSES = ['pending', 'past_due']
// Statuses under which the owner must not be charged any more.
const STOP_CHARGING_STATUSES = ['canceled', 'exempt']
// Their Asaas subscription is already stopped: its id must not make the row
// look billed when the admin marks it active again.
const STOPPED_STATUSES = ['canceled', 'exempt']

function laterDate(a, b) {
    if (!a) return b
    if (!b) return a
    return a > b ? a : b
}

/**
 * Admin status override.
 * - "Marcar ativa" on a pending or past_due barbershop with an Asaas
 *   subscription forgives the overdue charges (removed in Asaas) and gives
 *   access until the next real charge, never shortening the current period.
 * - "Cancelar assinatura" / "Marcar isenta" stop the Asaas subscription, as
 *   the owner's own cancel does, so nobody keeps paying for it.
 * Asaas first, then the database (saved only if unchanged).
 * @returns {Promise<{ canceledCharges: number }>}
 */
export function changeBillingStatus(barbershopId, status) {
    return withBarbershopLock(barbershopId, () => change(barbershopId, status))
}

async function change(barbershopId, status) {
    const { current, patch, today } = await planStatusChange(barbershopId, status)
    const subscriptionId = current.asaas_subscription_id

    let canceledCharges = 0
    let finalPatch = patch
    let asaasChanged = false
    let nextChargeOn = null
    if (status === 'active' && subscriptionId && FORGIVING_STATUSES.includes(current.status)) {
        const forgiven = await forgiveDueCharges(subscriptionId, today)
        nextChargeOn = forgiven.nextChargeOn
        canceledCharges = forgiven.canceled
        asaasChanged = canceledCharges > 0
        if (nextChargeOn) {
            // Until the next real charge, but a period still running is never cut short.
            const running = current.current_period_end && current.current_period_end > today ? current.current_period_end : null
            finalPatch = { ...patch, current_period_end: laterDate(running, nextChargeOn) }
        }
    }
    const checkoutId = current.asaas_checkout_id ?? null
    if (STOP_CHARGING_STATUSES.includes(status) && (subscriptionId || checkoutId) && current.status !== status) {
        await stopRemoteSubscription(subscriptionId, { barbershopId, checkoutId })
        asaasChanged = true
        if (checkoutId) finalPatch = { ...finalPatch, asaas_checkout_id: null, asaas_checkout_created_at: null }
    }
    // Marked active again after a cancellation or an exemption: the old
    // subscription was stopped when the row got there (owner or admin cancel,
    // admin exemption), so it is only forgotten (no Asaas call): the owner
    // can subscribe before this period ends.
    if (status === 'active' && subscriptionId && STOPPED_STATUSES.includes(current.status)) {
        finalPatch = { ...finalPatch, asaas_subscription_id: null }
    }

    try {
        await applyStatusChange(barbershopId, current, finalPatch, status)
    } catch (error) {
        if (!asaasChanged) throw error
        // Asaas already changed: tell the admin exactly what happened.
        throw new Error(error.message === 'ADMIN_STATUS_ROW_CHANGED' ? 'ADMIN_ACTIVE_PARTIAL' : 'ADMIN_STATUS_SAVE_FAILED', { cause: error })
    }

    // A pending barbershop never had its contract confirmed (that happens on
    // the first payment). Forgiven, its subscription goes on from the next
    // charge: confirm the contract now, or it would never be sent.
    if (current.status === 'pending' && nextChargeOn) {
        sendForgivenContractConfirmation({
            customerId: current.asaas_customer_id,
            billingType: current.billing_type,
            plan: current.plan,
            nextChargeOn: finalPatch.current_period_end ?? nextChargeOn
        })
    }
    return { canceledCharges }
}
