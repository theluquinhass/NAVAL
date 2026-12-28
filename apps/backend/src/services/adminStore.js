import { randomUUID } from 'node:crypto'
import { getAdminClient } from '../config/supabaseAdmin.js'
import { bookingImageCache } from './bookingImageCache.js'
import { adminFreeDaysPlan, adminStatusPatch } from './billingRules.js'

// Second documented exception in AGENTS.md allowed to use the service_role
// client. Reads barbershop and billing data cross-tenant for the admin panel.
// The only writes allowed here are admin overrides of billing_subscriptions
// (status, free days), removing an improper photo of a booking page, and their
// audit rows in billing_events; all
// Asaas-driven writes stay in billingStore.js.
const BARBERSHOP_COLS = 'id, name, slug, created_at, user_id'
const SUBSCRIPTION_COLS = 'status, plan, billing_type, current_period_end, canceled_at, asaas_subscription_id, asaas_customer_id'

export async function listBarbershops() {
    const { data, error } = await getAdminClient()
        .from('barbershops')
        .select(`${BARBERSHOP_COLS}, billing_subscriptions(${SUBSCRIPTION_COLS})`)
        .order('created_at', { ascending: false })
    if (error) throw new Error('ADMIN_READ_FAILED', { cause: error })
    return data
}

export async function getBarbershopDetail(barbershopId) {
    const { data, error } = await getAdminClient()
        .from('barbershops')
        .select(`*, billing_subscriptions(*), booking_page_images(kind, updated_at), referral_signups(referral_links(id, name))`)
        .eq('id', barbershopId)
        .maybeSingle()
    if (error) throw new Error('ADMIN_READ_FAILED', { cause: error })
    return data
}

function fortalezaToday() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date())
}

async function readSubscription(client, barbershopId) {
    const { data, error } = await client
        .from('billing_subscriptions')
        .select('status, current_period_end, asaas_subscription_id, asaas_checkout_id, asaas_checkout_created_at, asaas_customer_id, billing_type, plan')
        .eq('barbershop_id', barbershopId)
        .maybeSingle()
    if (error) throw new Error('ADMIN_READ_FAILED', { cause: error })
    if (!data) throw new Error('BARBERSHOP_NOT_FOUND')
    return data
}

// Audit row of an admin override. Non-fatal: a failed insert does not roll
// back the change. It carries the barbershop (listed by listAdminEvents) and,
// when there is one, the Asaas subscription.
async function insertAudit(client, barbershopId, current, event) {
    const { error: auditError } = await client
        .from('billing_events')
        .insert({
            id: `admin_${randomUUID()}`,
            event,
            barbershop_id: barbershopId,
            asaas_subscription_id: current.asaas_subscription_id ?? null
        })
    if (auditError) console.error('[admin] audit log failed', auditError.message)
}

/** Reads the subscription and the columns a status override writes. */
export async function planStatusChange(barbershopId, status) {
    const current = await readSubscription(getAdminClient(), barbershopId)
    const today = fortalezaToday()
    return { current, patch: adminStatusPatch(current, status, today), today }
}

/**
 * Saves a status override only if the row is still what planStatusChange read
 * (a webhook may have changed it while Asaas was called), then the audit row.
 * Throws ADMIN_STATUS_ROW_CHANGED when it was changed.
 */
export async function applyStatusChange(barbershopId, current, patch, status) {
    const client = getAdminClient()
    let query = client.from('billing_subscriptions').update(patch).eq('barbershop_id', barbershopId).eq('status', current.status)
    query = sameValue(query, 'current_period_end', current.current_period_end)
    query = sameValue(query, 'asaas_subscription_id', current.asaas_subscription_id)
    // A checkout opened meanwhile must not be erased by this override.
    query = sameValue(query, 'asaas_checkout_id', current.asaas_checkout_id)
    const { data, error } = await query.select('barbershop_id')
    if (error) throw new Error('ADMIN_WRITE_FAILED', { cause: error })
    if ((data?.length ?? 0) === 0) throw new Error('ADMIN_STATUS_ROW_CHANGED')
    await insertAudit(client, barbershopId, current, `ADMIN_STATUS_CHANGED_TO_${status.toUpperCase()}`)
}

/**
 * Reads the subscription and what `days` free days do to it (adminFreeDaysPlan).
 * Throws FREE_DAYS_NOT_ALLOWED / FREE_DAYS_CHECKOUT_OPEN before anything changes.
 */
export async function planFreeDays(barbershopId, days) {
    const current = await readSubscription(getAdminClient(), barbershopId)
    return { current, plan: adminFreeDaysPlan(current, days, fortalezaToday()) }
}

function sameValue(query, column, value) {
    return value === null || value === undefined ? query.is(column, null) : query.eq(column, value)
}

/**
 * Saves the planned columns only if the row is still what planFreeDays read
 * (a webhook or the owner may have changed it meanwhile), then the audit row
 * (ADMIN_FREE_DAYS_<n>). Throws FREE_DAYS_ROW_CHANGED when it was changed.
 */
export async function applyFreeDays(barbershopId, current, plan, days) {
    const client = getAdminClient()
    let query = client.from('billing_subscriptions').update(plan.patch).eq('barbershop_id', barbershopId).eq('status', current.status)
    query = sameValue(query, 'current_period_end', current.current_period_end)
    query = sameValue(query, 'asaas_subscription_id', current.asaas_subscription_id)
    query = sameValue(query, 'asaas_checkout_id', current.asaas_checkout_id)
    const { data, error } = await query.select('barbershop_id')
    if (error) throw new Error('ADMIN_WRITE_FAILED', { cause: error })
    if ((data?.length ?? 0) === 0) throw new Error('FREE_DAYS_ROW_CHANGED')
    await insertAudit(client, barbershopId, current, `ADMIN_FREE_DAYS_${days}`)
}

/** Removes a photo of the public booking page (improper content), with audit. */
export async function removeBookingImage(barbershopId, kind) {
    const client = getAdminClient()
    const { data, error } = await client
        .from('booking_page_images')
        .delete()
        .eq('profile_id', barbershopId)
        .eq('kind', kind)
        .select('kind')
    if (error) throw new Error('ADMIN_WRITE_FAILED', { cause: error })
    if ((data?.length ?? 0) === 0) throw new Error('IMAGE_NOT_FOUND')
    bookingImageCache.clear()
    await insertAudit(client, barbershopId, {}, `ADMIN_REMOVED_BOOKING_${kind.toUpperCase()}`)
}

export async function listBillingEvents(asaasSubscriptionId) {
    const { data, error } = await getAdminClient()
        .from('billing_events')
        // The column is received_at; the panel reads it as created_at.
        .select('id, event, asaas_payment_id, created_at:received_at')
        .eq('asaas_subscription_id', asaasSubscriptionId)
        .order('received_at', { ascending: false })
        .limit(50)
    if (error) throw new Error('ADMIN_READ_FAILED', { cause: error })
    return data ?? []
}

/** Admin audit rows of one barbershop (with or without an Asaas subscription). */
export async function listAdminEvents(barbershopId) {
    const { data, error } = await getAdminClient()
        .from('billing_events')
        .select('id, event, asaas_payment_id, created_at:received_at')
        .eq('barbershop_id', barbershopId)
        .order('received_at', { ascending: false })
        .limit(50)
    if (error) throw new Error('ADMIN_READ_FAILED', { cause: error })
    return data ?? []
}
