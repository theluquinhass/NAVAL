import { getAdminClient } from '../config/supabaseAdmin.js'

// The only module allowed to use the service_role client. It touches the
// billing tables only; tenant data is always read with the user's JWT.
const SUBSCRIPTIONS = 'billing_subscriptions'
const EVENTS = 'billing_events'
const ROW_COLUMNS = 'barbershop_id, status, asaas_customer_id, asaas_subscription_id, billing_type, current_period_end, canceled_at, plan'

export async function findSubscriptionByAsaasId(asaasSubscriptionId) {
    const { data, error } = await getAdminClient()
        .from(SUBSCRIPTIONS)
        .select(ROW_COLUMNS)
        .eq('asaas_subscription_id', asaasSubscriptionId)
        .maybeSingle()
    if (error) throw new Error('BILLING_READ_FAILED', { cause: error })
    return data
}

export async function findSubscriptionByCheckoutId(checkoutId) {
    const { data, error } = await getAdminClient()
        .from(SUBSCRIPTIONS)
        .select(`${ROW_COLUMNS}, asaas_checkout_id, asaas_checkout_created_at`)
        .eq('asaas_checkout_id', checkoutId)
        .maybeSingle()
    if (error) throw new Error('BILLING_READ_FAILED', { cause: error })
    return data
}

export async function updateSubscription(barbershopId, patch) {
    const { error } = await getAdminClient()
        .from(SUBSCRIPTIONS)
        .update(patch)
        .eq('barbershop_id', barbershopId)
    if (error) throw new Error('BILLING_WRITE_FAILED', { cause: error })
}

/**
 * Compare-and-set for checkout: saves only if the row still points at the
 * subscription read before calling Asaas, so two concurrent checkouts cannot
 * both win. Returns false when another request changed it first.
 */
export async function replaceSubscriptionIfUnchanged(barbershopId, expectedSubscriptionId, patch) {
    const base = getAdminClient().from(SUBSCRIPTIONS).update(patch).eq('barbershop_id', barbershopId)
    const guarded = expectedSubscriptionId
        ? base.eq('asaas_subscription_id', expectedSubscriptionId)
        : base.is('asaas_subscription_id', null)
    const { data, error } = await guarded.select('barbershop_id')
    if (error) throw new Error('BILLING_WRITE_FAILED', { cause: error })
    return (data?.length ?? 0) > 0
}

export async function hasProcessedEvent(eventId) {
    const { data, error } = await getAdminClient().from(EVENTS).select('id').eq('id', eventId).maybeSingle()
    if (error) throw new Error('BILLING_READ_FAILED', { cause: error })
    return Boolean(data)
}

export async function recordEvent(event) {
    const { error } = await getAdminClient()
        .from(EVENTS)
        .upsert({
            id: event.id,
            event: event.event,
            asaas_payment_id: event.paymentId,
            asaas_subscription_id: event.subscriptionId,
            ...(event.barbershopId ? { barbershop_id: event.barbershopId } : {})
        }, { onConflict: 'id', ignoreDuplicates: true })
    if (error) throw new Error('BILLING_WRITE_FAILED', { cause: error })
}

/** Free trials whose last day ('YYYY-MM-DD', inclusive) is in [firstDay, lastDay]. */
export async function listTrialsEndingBetween(firstDay, lastDay) {
    const { data, error } = await getAdminClient()
        .from(SUBSCRIPTIONS)
        .select('barbershop_id, current_period_end')
        .eq('status', 'trial')
        .gte('current_period_end', firstDay)
        .lte('current_period_end', lastDay)
    if (error) throw new Error('BILLING_READ_FAILED', { cause: error })
    return data ?? []
}

/**
 * Compare-and-set for the card checkout: saves only if the row still points at
 * the checkout read before calling Asaas (null = none), so a double submit
 * cannot leave a live checkout NAVAL does not track.
 */
export async function replaceCheckoutIfUnchanged(barbershopId, expectedCheckoutId, patch) {
    const base = getAdminClient().from(SUBSCRIPTIONS).update(patch).eq('barbershop_id', barbershopId)
    const guarded = expectedCheckoutId ? base.eq('asaas_checkout_id', expectedCheckoutId) : base.is('asaas_checkout_id', null)
    const { data, error } = await guarded.select('barbershop_id')
    if (error) throw new Error('BILLING_WRITE_FAILED', { cause: error })
    return (data?.length ?? 0) > 0
}

/**
 * Applies a webhook patch that changes the status only if the row still has
 * the status read before (the status poll and the real webhook may apply the
 * same payment at once). Returns false when another request changed it first.
 */
export async function updateSubscriptionIfStatus(barbershopId, expectedStatus, patch) {
    const { data, error } = await getAdminClient()
        .from(SUBSCRIPTIONS)
        .update(patch)
        .eq('barbershop_id', barbershopId)
        .eq('status', expectedStatus)
        .select('barbershop_id')
    if (error) throw new Error('BILLING_WRITE_FAILED', { cause: error })
    return (data?.length ?? 0) > 0
}

/**
 * Keeps the amount paid by a barbershop that came from a referral link (no-op
 * for the others; one row per Asaas payment, so CONFIRMED + RECEIVED count once).
 */
export async function recordReferralPayment(barbershopId, paymentId, amount) {
    const { error } = await getAdminClient().rpc('referral_record_payment', {
        p_barbershop_id: barbershopId, p_payment_id: paymentId, p_amount: amount
    })
    if (error) throw new Error('BILLING_WRITE_FAILED', { cause: error })
}

/** Refund or chargeback: the payment leaves the total of its referral link. */
export async function reverseReferralPayment(paymentId) {
    const { error } = await getAdminClient().rpc('referral_reverse_payment', { p_payment_id: paymentId })
    if (error) throw new Error('BILLING_WRITE_FAILED', { cause: error })
}
