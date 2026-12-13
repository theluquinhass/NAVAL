import { forgiveDueCharges } from './billingService.js'
import { applyStatusChange, planStatusChange } from './adminStore.js'
import { withBarbershopLock } from './adminLocks.js'

// Rows where "Marcar ativa" means "forgive what is owed" (the admin panel
// warns about it for the same statuses).
const FORGIVING_STATUSES = ['pending', 'past_due']

/**
 * Admin status override. "Marcar ativa" on a pending or past_due barbershop
 * with an Asaas subscription forgives the charges already due (removed in
 * Asaas) and gives access until the next real charge, which opens the next
 * period. Asaas first, then the database (saved only if unchanged):
 * ADMIN_ACTIVE_PARTIAL when charges were removed but the row changed meanwhile.
 * @returns {Promise<{ canceledCharges: number }>}
 */
export function changeBillingStatus(barbershopId, status) {
    return withBarbershopLock(barbershopId, () => change(barbershopId, status))
}

async function change(barbershopId, status) {
    const { current, patch, today } = await planStatusChange(barbershopId, status)

    let canceledCharges = 0
    let finalPatch = patch
    if (status === 'active' && current.asaas_subscription_id && FORGIVING_STATUSES.includes(current.status)) {
        const { canceled, nextChargeOn } = await forgiveDueCharges(current.asaas_subscription_id, today)
        canceledCharges = canceled
        if (nextChargeOn) finalPatch = { ...patch, current_period_end: nextChargeOn }
    }

    try {
        await applyStatusChange(barbershopId, current, finalPatch, status)
    } catch (error) {
        if (canceledCharges > 0) throw new Error('ADMIN_ACTIVE_PARTIAL', { cause: error })
        throw error
    }
    return { canceledCharges }
}
