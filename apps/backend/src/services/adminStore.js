import { randomUUID } from 'node:crypto'
import { getAdminClient } from '../config/supabaseAdmin.js'
import { adminStatusPatch } from './billingRules.js'

// Second documented exception in AGENTS.md allowed to use the service_role
// client. Reads barbershop and billing data cross-tenant for the admin panel.
// The only write allowed here is patching billing_subscriptions.status for
// admin-initiated overrides; all Asaas-driven writes stay in billingStore.js.
const BARBERSHOP_COLS = 'id, name, slug, created_at, user_id'
const SUBSCRIPTION_COLS = 'status, billing_type, current_period_end, canceled_at, asaas_subscription_id, asaas_customer_id'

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
        .select(`*, billing_subscriptions(*)`)
        .eq('id', barbershopId)
        .maybeSingle()
    if (error) throw new Error('ADMIN_READ_FAILED', { cause: error })
    return data
}

function fortalezaToday() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date())
}

export async function patchBillingStatus(barbershopId, status) {
    const client = getAdminClient()
    const { data: current, error: readError } = await client
        .from('billing_subscriptions')
        .select('status, current_period_end, asaas_subscription_id')
        .eq('barbershop_id', barbershopId)
        .maybeSingle()
    if (readError) throw new Error('ADMIN_READ_FAILED', { cause: readError })
    if (!current) throw new Error('BARBERSHOP_NOT_FOUND')

    const { error } = await client
        .from('billing_subscriptions')
        .update(adminStatusPatch(current, status, fortalezaToday()))
        .eq('barbershop_id', barbershopId)
    if (error) throw new Error('ADMIN_WRITE_FAILED', { cause: error })

    // Audit: non-fatal — a failed insert does not roll back the status change.
    // Linked to the subscription so the barbershop detail lists it.
    const { error: auditError } = await client
        .from('billing_events')
        .insert({
            id: `admin_${randomUUID()}`,
            event: `ADMIN_STATUS_CHANGED_TO_${status.toUpperCase()}`,
            asaas_subscription_id: current.asaas_subscription_id ?? null
        })
    if (auditError) console.error('[admin] audit log failed', auditError.message)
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
