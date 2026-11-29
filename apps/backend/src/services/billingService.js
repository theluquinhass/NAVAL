import { createUserClient } from '../config/supabase.js'
import { getAsaasConfig, isBillingConfigured } from '../config/billing.js'
import { createAsaasClient } from './asaasClient.js'
import { clearBillingAccessCache, getOwnerBillingRow } from './billingAccessService.js'
import { findSubscriptionByAsaasId, hasProcessedEvent, recordEvent, updateSubscription } from './billingStore.js'
import { SUBSCRIPTION_PRICE, missedPaymentEvent, nextStateForEvent } from './billingRules.js'

const TIME_ZONE = 'America/Fortaleza'
const OPEN_PAYMENT_STATUSES = ['PENDING', 'OVERDUE']
const RECONCILABLE_STATUSES = ['pending', 'past_due']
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

function findOpenInvoiceUrl(payments) {
    return payments?.find((payment) => OPEN_PAYMENT_STATUSES.includes(payment.status))?.invoiceUrl ?? null
}

async function openInvoiceUrl(asaas, subscriptionId) {
    return findOpenInvoiceUrl((await asaas.listSubscriptionPayments(subscriptionId))?.data)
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
    if (!RECONCILABLE_STATUSES.includes(row.status) || !row.has_asaas_subscription || !isBillingConfigured()) {
        return toBilling(row)
    }
    try {
        const ids = await readAsaasIds(supabase, row.barbershop_id)
        const payments = (await createAsaasClient(getAsaasConfig()).listSubscriptionPayments(ids.asaas_subscription_id))?.data ?? []
        // The checkout page polls this while the owner pays, so a paid charge
        // whose webhook was lost (tunnel down, wrong URL) still unlocks NAVAL.
        const missed = missedPaymentEvent(row, ids.asaas_subscription_id, payments)
        const current = missed && (await handleWebhookEvent(missed)).applied ? await requireOwnerRow(supabase) : row
        return toBilling(current, findOpenInvoiceUrl(payments))
    } catch (error) {
        // The status page still works without the invoice link or reconciliation.
        console.error('[billing] payment lookup failed', error.message, error.cause?.status ?? '')
        return toBilling(row)
    }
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

    try {
        await updateSubscription(barbershopId, {
            status: stillPaid ? 'active' : 'pending',
            asaas_customer_id: customerId,
            asaas_subscription_id: subscription.id,
            billing_type: billingType,
            canceled_at: null
        })
    } catch (error) {
        // Not saved here means NAVAL would never cancel it: undo it in Asaas
        // so a retry cannot leave extra subscriptions charging the owner.
        await deleteRemoteSubscription(asaas, subscription.id).catch((undoError) => {
            console.error('[billing] orphan Asaas subscription', subscription.id, undoError.message)
        })
        throw error
    }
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
