import { createUserClient } from '../config/supabase.js'
import { getAsaasConfig, isBillingConfigured } from '../config/billing.js'
import { createAsaasClient } from './asaasClient.js'
import { clearBillingAccessCache, getOwnerBillingRow } from './billingAccessService.js'
import { findSubscriptionByAsaasId, hasProcessedEvent, recordEvent, updateSubscription } from './billingStore.js'
import { SUBSCRIPTION_PRICE, nextStateForEvent } from './billingRules.js'

const TIME_ZONE = 'America/Fortaleza'
const OPEN_PAYMENT_STATUSES = ['PENDING', 'OVERDUE']
const CANCELABLE_STATUSES = ['active', 'past_due']

export function fortalezaToday(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now)
}

function requireAsaas() {
    const config = getAsaasConfig()
    if (!isBillingConfigured(config)) throw new Error('BILLING_NOT_CONFIGURED')
    return createAsaasClient(config)
}

async function requireOwnerRow(supabase) {
    const row = await getOwnerBillingRow(supabase)
    if (!row) throw new Error('BARBERSHOP_NOT_FOUND')
    return row
}

async function readAsaasIds(supabase, barbershopId) {
    const { data, error } = await supabase
        .from('billing_subscriptions')
        .select('asaas_customer_id, asaas_subscription_id')
        .eq('barbershop_id', barbershopId)
        .maybeSingle()
    if (error) throw new Error('BILLING_READ_FAILED', { cause: error })
    return data ?? {}
}

async function openInvoiceUrl(asaas, subscriptionId) {
    const payments = await asaas.listSubscriptionPayments(subscriptionId)
    return payments?.data?.find((payment) => OPEN_PAYMENT_STATUSES.includes(payment.status))?.invoiceUrl ?? null
}

function isNotFound(error) {
    return error.message === 'ASAAS_REQUEST_FAILED' && error.cause?.status === 404
}

async function deleteRemoteSubscription(asaas, subscriptionId) {
    try {
        await asaas.deleteSubscription(subscriptionId)
    } catch (error) {
        if (!isNotFound(error)) throw error
    }
}

function toBilling(row, invoiceUrl = null) {
    return {
        status: row.status,
        hasAccess: row.has_access,
        billingType: row.billing_type,
        currentPeriodEnd: row.current_period_end,
        graceEndsOn: row.grace_ends_on,
        canceledAt: row.canceled_at,
        price: SUBSCRIPTION_PRICE.toFixed(2),
        invoiceUrl
    }
}

export async function getBilling(token) {
    const supabase = createUserClient(token)
    const row = await requireOwnerRow(supabase)
    let invoiceUrl = null
    if (['pending', 'past_due'].includes(row.status) && row.has_asaas_subscription && isBillingConfigured()) {
        try {
            const ids = await readAsaasIds(supabase, row.barbershop_id)
            invoiceUrl = await openInvoiceUrl(createAsaasClient(getAsaasConfig()), ids.asaas_subscription_id)
        } catch (error) {
            // The status page still works without the invoice link.
            console.error('[billing] invoice lookup failed', error.message, error.cause?.status ?? '')
        }
    }
    return toBilling(row, invoiceUrl)
}

async function readBarbershopName(supabase, barbershopId) {
    const { data, error } = await supabase.from('barbershops').select('name').eq('id', barbershopId).maybeSingle()
    if (error) throw new Error('BILLING_READ_FAILED', { cause: error })
    return data?.name ?? 'Barbearia'
}

export async function startCheckout(token, user, { cpfCnpj, billingType }) {
    const asaas = requireAsaas()
    const supabase = createUserClient(token)
    const row = await requireOwnerRow(supabase)
    if (row.status === 'exempt' || (row.has_access && row.status !== 'canceled')) throw new Error('ALREADY_SUBSCRIBED')

    const barbershopId = row.barbershop_id
    const ids = await readAsaasIds(supabase, barbershopId)
    // A pending checkout may be restarted (other payment method): drop the old
    // subscription first so only one can ever charge the owner.
    if (row.status === 'pending' && ids.asaas_subscription_id) {
        await deleteRemoteSubscription(asaas, ids.asaas_subscription_id)
    }

    const customerId = ids.asaas_customer_id ?? (await asaas.createCustomer({
        name: await readBarbershopName(supabase, barbershopId),
        cpfCnpj,
        email: user.email || undefined,
        externalReference: barbershopId
    })).id

    const today = fortalezaToday()
    const stillPaid = row.status === 'canceled' && row.current_period_end > today
    const subscription = await asaas.createSubscription({
        customer: customerId,
        billingType,
        value: SUBSCRIPTION_PRICE,
        nextDueDate: stillPaid ? row.current_period_end : today,
        cycle: 'MONTHLY',
        description: 'Assinatura NAVAL',
        externalReference: barbershopId
    })

    await updateSubscription(barbershopId, {
        status: stillPaid ? 'active' : 'pending',
        asaas_customer_id: customerId,
        asaas_subscription_id: subscription.id,
        billing_type: billingType,
        canceled_at: null
    })
    clearBillingAccessCache(user.id)

    return { checkoutUrl: stillPaid ? null : await openInvoiceUrl(asaas, subscription.id) }
}

export async function cancelSubscription(token, userId) {
    const asaas = requireAsaas()
    const supabase = createUserClient(token)
    const row = await requireOwnerRow(supabase)
    if (!CANCELABLE_STATUSES.includes(row.status)) throw new Error('NOTHING_TO_CANCEL')

    const ids = await readAsaasIds(supabase, row.barbershop_id)
    if (ids.asaas_subscription_id) await deleteRemoteSubscription(asaas, ids.asaas_subscription_id)
    await updateSubscription(row.barbershop_id, { status: 'canceled', canceled_at: new Date().toISOString() })
    clearBillingAccessCache(userId)
    return getBilling(token)
}

/** Applies an Asaas webhook event once. Unknown subscriptions/events are recorded and ignored. */
export async function handleWebhookEvent(event) {
    if (await hasProcessedEvent(event.id)) return { duplicate: true, applied: false }

    let applied = false
    if (event.subscriptionId) {
        const row = await findSubscriptionByAsaasId(event.subscriptionId)
        const patch = row ? nextStateForEvent(row, event) : null
        if (patch) {
            await updateSubscription(row.barbershop_id, patch)
            clearBillingAccessCache()
            applied = true
        }
    }
    await recordEvent(event)
    return { duplicate: false, applied }
}
