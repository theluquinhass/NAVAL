import { getAdminClient } from '../config/supabaseAdmin.js'

// Second documented exception in AGENTS.md allowed to use the service_role
// client. Reads barbershop and billing data cross-tenant for the admin panel.
// Never writes tenant data; billing writes go through billingStore.js.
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

export async function listBillingEvents(asaasSubscriptionId) {
    const { data, error } = await getAdminClient()
        .from('billing_events')
        .select('id, event, asaas_payment_id, created_at')
        .eq('asaas_subscription_id', asaasSubscriptionId)
        .order('created_at', { ascending: false })
        .limit(50)
    if (error) throw new Error('ADMIN_READ_FAILED', { cause: error })
    return data ?? []
}
