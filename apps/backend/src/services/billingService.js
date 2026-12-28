import { createUserClient } from '../config/supabase.js'
import { getAsaasConfig, getCheckoutReturnUrl, isBillingConfigured } from '../config/billing.js'
import { createAsaasClient } from './asaasClient.js'
import { clearBillingAccessCache, getOwnerBillingRow } from './billingAccessService.js'
import { sendContractConfirmation } from './contractEmail.js'
import { findSubscriptionByAsaasId, findSubscriptionByCheckoutId, hasProcessedEvent, recordEvent, recordReferralPayment, replaceCheckoutIfUnchanged, replaceSubscriptionIfUnchanged, reverseReferralPayment, updateSubscription, updateSubscriptionIfStatus } from './billingStore.js'
import { DEFAULT_PLAN, PAID_EVENTS, PLANS, REVERSED_EVENTS, addDays, addMonths, buildReactivationCheckout, checkoutLinkPatch, firstPaymentCandidate, isCheckoutOpen, missedPaymentEvent, nextStateForEvent, paymentSuccessUrl, planOf, refundOutcome } from './billingRules.js'

const TIME_ZONE = 'America/Fortaleza'
const OPEN_PAYMENT_STATUSES = ['PENDING', 'OVERDUE']
// Statuses whose open charge and late webhooks the status page checks in Asaas.
// An active Pix owner is checked too (see getBilling): Pix does not charge by
// itself, the owner pays each renewal on the Asaas invoice.
const RECONCILABLE_STATUSES = ['pending', 'past_due']
// Rows whose access still runs without an Asaas subscription charging: a new
// subscription only charges when that period ends (card via Asaas Checkout).
const CARD_REACTIVATION_STATUSES = ['canceled', 'trial']
const CANCELABLE_STATUSES = ['active', 'past_due']
// A row that becomes 'active' coming from these is a new contract (first
// payment, end of a trial or a reactivation): the owner gets the confirmation.
// past_due -> active is a late renewal, not a new contract.
const CONTRACT_START_STATUSES = ['pending', 'trial', 'canceled']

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
        .select('asaas_customer_id, asaas_subscription_id, asaas_checkout_id, asaas_checkout_created_at')
        .eq('barbershop_id', barbershopId)
        .maybeSingle()
    if (error) throw new Error('BILLING_READ_FAILED', { cause: error })
    return data ?? {}
}

// The charge to pay now: an overdue one first, else the pending one due soonest.
function findOpenInvoice(payments) {
    const open = (payments ?? []).filter((payment) => OPEN_PAYMENT_STATUSES.includes(payment.status) && payment.invoiceUrl)
    const overdue = open.find((payment) => payment.status === 'OVERDUE')
    if (overdue) return overdue
    return open.reduce((soonest, payment) => (!soonest || (payment.dueDate ?? '') < (soonest.dueDate ?? '') ? payment : soonest), null)
}

function findOpenInvoiceUrl(payments) {
    return findOpenInvoice(payments)?.invoiceUrl ?? null
}

async function openInvoiceUrl(asaas, subscriptionId) {
    return findOpenInvoiceUrl(await subscriptionPayments(asaas, subscriptionId))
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

async function subscriptionPayments(asaas, subscriptionId, status) {
    return (await asaas.listPayments({ subscription: subscriptionId, status }))?.data ?? []
}

function paymentDueOn(payment, dueDate) {
    return { billingType: payment.billingType, value: payment.value, dueDate }
}

// Runs the undo steps newest first. Every step that fails is reported.
async function runUndo(steps) {
    const failures = []
    for (const step of [...steps].reverse()) {
        try {
            await step()
        } catch (error) {
            failures.push(error)
        }
    }
    return failures
}

/**
 * Free days for a paying subscription (admin): the charges Asaas already
 * generated and not paid yet, and the next one still to be generated, all move
 * `days` later. Asaas generates each charge up to 40 days ahead, so moving only
 * the subscription would leave the generated charge on its old date.
 *
 * All or nothing: when a step fails, the steps already done are undone
 * (FREE_DAYS_ASAAS_FAILED); if the undo fails too, FREE_DAYS_ASAAS_PARTIAL.
 * Refuses FREE_DAYS_OVERDUE when a charge is overdue (it would stay owed).
 * @returns {Promise<{ movedPayments: number, undo: () => Promise<Error[]> }>}
 *   undo puts Asaas back (when the database cannot be saved afterwards)
 */
export async function postponeSubscriptionCharges(subscriptionId, days) {
    const asaas = requireAsaas()
    let subscription
    let pending
    try {
        if ((await subscriptionPayments(asaas, subscriptionId, 'OVERDUE')).length > 0) throw new Error('FREE_DAYS_OVERDUE')
        subscription = await asaas.getSubscription(subscriptionId)
        pending = (await subscriptionPayments(asaas, subscriptionId, 'PENDING')).filter((payment) => payment.dueDate)
    } catch (error) {
        if (error.message === 'FREE_DAYS_OVERDUE') throw error
        throw new Error('FREE_DAYS_ASAAS_FAILED', { cause: error })
    }

    const undoSteps = []
    try {
        for (const payment of pending) {
            await asaas.updatePayment(payment.id, paymentDueOn(payment, addDays(payment.dueDate, days)))
            undoSteps.push(() => asaas.updatePayment(payment.id, paymentDueOn(payment, payment.dueDate)))
        }
        if (subscription?.nextDueDate) {
            await asaas.updateSubscription(subscriptionId, { nextDueDate: addDays(subscription.nextDueDate, days) })
            undoSteps.push(() => asaas.updateSubscription(subscriptionId, { nextDueDate: subscription.nextDueDate }))
        }
    } catch (error) {
        const undoFailures = await runUndo(undoSteps)
        throw new Error(undoFailures.length ? 'FREE_DAYS_ASAAS_PARTIAL' : 'FREE_DAYS_ASAAS_FAILED', { cause: error })
    }
    return { movedPayments: pending.length, undo: () => runUndo(undoSteps) }
}

/**
 * "Marcar ativa" on a pending or past_due barbershop (admin): forgives what is
 * overdue (OVERDUE charges, and PENDING ones due before today), removing them
 * in Asaas. A charge due today is kept: the owner may be paying it right now.
 * The subscription and its next charge stay: access goes until that charge,
 * which opens the next period, so the owner always has an invoice to pay.
 * A subscription already gone in Asaas (404) has nothing to forgive. Without
 * billing configured nothing is touched.
 * Errors: ADMIN_ACTIVE_ASAAS_FAILED (nothing removed) or
 * ADMIN_ACTIVE_ASAAS_PARTIAL (some removed, then a failure).
 * @param {string} today 'YYYY-MM-DD' in America/Fortaleza
 * @returns {Promise<{ canceled: number, nextChargeOn: string|null }>}
 */
export async function forgiveDueCharges(subscriptionId, today) {
    if (!isBillingConfigured()) return { canceled: 0, nextChargeOn: null }
    const asaas = createAsaasClient(getAsaasConfig())
    let pending
    let overdue
    let subscription
    try {
        subscription = await asaas.getSubscription(subscriptionId)
        pending = (await subscriptionPayments(asaas, subscriptionId, 'PENDING')).filter((payment) => payment.dueDate)
        overdue = await subscriptionPayments(asaas, subscriptionId, 'OVERDUE')
    } catch (error) {
        if (isNotFound(error)) return { canceled: 0, nextChargeOn: null }
        throw new Error('ADMIN_ACTIVE_ASAAS_FAILED', { cause: error })
    }

    const toForgive = [...overdue, ...pending.filter((payment) => payment.dueDate < today)]
    let canceled = 0
    for (const payment of toForgive) {
        try {
            await asaas.deletePayment(payment.id)
            canceled += 1
        } catch (error) {
            if (!isNotFound(error)) {
                throw new Error(canceled ? 'ADMIN_ACTIVE_ASAAS_PARTIAL' : 'ADMIN_ACTIVE_ASAAS_FAILED', { cause: error })
            }
        }
    }

    const upcoming = pending.map((payment) => payment.dueDate).filter((dueDate) => dueDate >= today).sort()
    const nextChargeOn = upcoming[0] ?? (subscription?.deleted ? null : (subscription?.nextDueDate >= today ? subscription.nextDueDate : null))
    return { canceled, nextChargeOn }
}

/**
 * "Cancelar assinatura" / "Marcar isenta" (admin): the owner must stop being
 * charged, as when they cancel in the panel. A subscription already gone in
 * Asaas (404) is fine. Errors: ADMIN_STOP_ASAAS_FAILED, BILLING_NOT_CONFIGURED.
 */
export async function stopRemoteSubscription(subscriptionId, { barbershopId = null, checkoutId = null } = {}) {
    const asaas = requireAsaas()
    try {
        // An open card checkout too: finished later, it would create a
        // subscription that reactivates or charges the barbershop.
        await stopEveryCharge(asaas, barbershopId, { asaas_subscription_id: subscriptionId, asaas_checkout_id: checkoutId })
    } catch (error) {
        throw new Error('ADMIN_STOP_ASAAS_FAILED', { cause: error })
    }
}

/**
 * Admin free days on a row whose card checkout expired: the owner may have
 * finished it (webhook lost), and that subscription would charge on the old
 * date. Links it ('linked': the caller asks to try again) or forgets the
 * expired checkout ('cleared'). Errors: FREE_DAYS_ASAAS_FAILED.
 */
export async function settleStaleCheckout(barbershopId, row) {
    if (!row.asaas_checkout_id || isCheckoutOpen(row)) return 'none'
    const asaas = requireAsaas()
    let finished
    try {
        finished = await closeCheckout(asaas, barbershopId, row.asaas_checkout_id)
    } catch (error) {
        throw new Error('FREE_DAYS_ASAAS_FAILED', { cause: error })
    }
    if (finished) {
        await linkFinishedCheckout({ barbershop_id: barbershopId, ...row }, row.asaas_checkout_id, finished)
        return 'linked'
    }
    await replaceCheckoutIfUnchanged(barbershopId, row.asaas_checkout_id, { asaas_checkout_id: null, asaas_checkout_created_at: null })
    return 'cleared'
}

/**
 * Drops the Asaas subscription of a barbershop the admin turns into a trial.
 * Refuses FREE_DAYS_ALREADY_PAID when a charge was paid (the webhook may not
 * have reached NAVAL yet): deleting it would lose a paying subscription.
 */
export async function dropUnpaidSubscription(subscriptionId, row = {}) {
    const asaas = requireAsaas()
    let payments
    try {
        const remote = await asaas.getSubscription(subscriptionId)
        // Already deleted (e.g. a canceled plan): nothing charges, nothing to drop.
        if (remote?.deleted) return
        payments = await subscriptionPayments(asaas, subscriptionId)
    } catch (error) {
        if (isNotFound(error)) return
        throw new Error('FREE_DAYS_ASAAS_FAILED', { cause: error })
    }
    // Old payments already counted in the row's period (a former customer)
    // do not block; only one NAVAL has not applied yet (webhook still coming).
    if (missedPaymentEvent(row, subscriptionId, payments)) throw new Error('FREE_DAYS_ALREADY_PAID')
    try {
        await deleteRemoteSubscription(asaas, subscriptionId)
    } catch (error) {
        throw new Error('FREE_DAYS_ASAAS_FAILED', { cause: error })
    }
}

// A checkout that was never paid can no longer create a subscription. Asaas
// answers 404 (unknown) or 400 (already expired, canceled or paid).
async function cancelRemoteCheckout(asaas, checkoutId) {
    try {
        await asaas.cancelCheckout(checkoutId)
        return 'canceled'
    } catch (error) {
        const status = error.cause?.status
        if (error.message !== 'ASAAS_REQUEST_FAILED' || (status !== 404 && status !== 400)) throw error
        return status === 400 ? 'closed' : 'unknown'
    }
}

/**
 * Closes the barbershop's card checkout. When Asaas says it is already closed
 * (400), the owner may have finished it: the subscription it created would
 * charge without NAVAL knowing (its webhook can be late or lost). That
 * subscription is returned so the caller links or stops it; null otherwise.
 */
async function closeCheckout(asaas, barbershopId, checkoutId) {
    // 'closed' (400) or 'unknown' (404): either way it may have been finished.
    if (await cancelRemoteCheckout(asaas, checkoutId) === 'canceled') return null
    const { data } = await asaas.listSubscriptions({ externalReference: barbershopId })
    return (data ?? []).find((subscription) => subscription.checkoutSession === checkoutId
        && !subscription.deleted && subscription.status !== 'INACTIVE') ?? null
}

/**
 * The checkout is closed in Asaas and created nothing: the row stops pointing
 * at it right away, so a later failure (e.g. a CPF Asaas refuses) does not
 * leave the panel on "Estamos confirmando seu cartão".
 */
async function forgetClosedCheckout(barbershopId, checkoutId) {
    const forgotten = await replaceCheckoutIfUnchanged(barbershopId, checkoutId, { asaas_checkout_id: null, asaas_checkout_created_at: null })
    // Not forgotten: the row changed meanwhile (e.g. the webhook just linked
    // that checkout's card). Going on could save a second checkout.
    if (!forgotten) throw new Error('CHECKOUT_IN_PROGRESS')
}

/**
 * The finished checkout's subscription becomes the barbershop's (as the
 * webhook would), only if the row still points at that checkout: the webhook
 * may link it at the same moment, and the contract e-mail must go out once.
 */
async function linkFinishedCheckout(row, checkoutId, subscription) {
    const patch = checkoutLinkPatch(subscription)
    if (!(await replaceCheckoutIfUnchanged(row.barbershop_id, checkoutId, patch))) return
    clearBillingAccessCache()
    sendContractEmailsLater([{
        customerId: patch.asaas_customer_id,
        billingType: patch.billing_type,
        plan: patch.plan ?? row.plan,
        nextChargeOn: subscription.nextDueDate ?? row.current_period_end ?? null
    }])
}

function toBilling(row, { invoiceUrl = null, invoiceDueDate = null, cardPending = false } = {}) {
    const plan = PLANS[row.plan] ? row.plan : DEFAULT_PLAN
    return {
        status: row.status,
        hasAccess: row.has_access,
        billingType: row.billing_type,
        currentPeriodEnd: row.current_period_end,
        graceEndsOn: row.grace_ends_on,
        canceledAt: row.canceled_at,
        plan,
        price: PLANS[plan].price.toFixed(2),
        // Only a subscription that Asaas charges can switch plans.
        hasAsaasSubscription: Boolean(row.has_asaas_subscription),
        // Active, but nothing renews it: the owner must subscribe to go on.
        needsSubscription: isUnbilledActive(row),
        invoiceUrl,
        // Due date of that open charge ('YYYY-MM-DD'), for "vence em".
        invoiceDueDate: invoiceUrl ? invoiceDueDate : null,
        // Reactivation checkout opened but Asaas has not confirmed the card yet.
        cardPending
    }
}

export async function getBilling(token) {
    const supabase = createUserClient(token)
    const row = await requireOwnerRow(supabase)
    if (CARD_REACTIVATION_STATUSES.includes(row.status) || isUnbilledActive(row)) {
        const ids = await readAsaasIds(supabase, row.barbershop_id)
        // An abandoned checkout expires in Asaas: it is not "in confirmation" forever.
        return toBilling(row, { cardPending: isCheckoutOpen(ids) })
    }
    const activePix = row.status === 'active' && row.billing_type === 'PIX'
    const activeLate = row.status === 'active' && Boolean(row.current_period_end) && row.current_period_end < fortalezaToday()
    if ((!RECONCILABLE_STATUSES.includes(row.status) && !activePix && !activeLate) || !row.has_asaas_subscription || !isBillingConfigured()) {
        return toBilling(row)
    }
    try {
        const ids = await readAsaasIds(supabase, row.barbershop_id)
        // Every charge of the subscription (up to 100), not the 10-item default page.
        const payments = await subscriptionPayments(createAsaasClient(getAsaasConfig()), ids.asaas_subscription_id)
        // The checkout page polls this while the owner pays, so a paid charge
        // whose webhook was lost (tunnel down, wrong URL) still unlocks NAVAL.
        const missed = missedPaymentEvent(row, ids.asaas_subscription_id, payments)
        const current = missed && (await handleWebhookEvent(missed)).applied ? await requireOwnerRow(supabase) : row
        const invoice = findOpenInvoice(payments)
        return toBilling(current, { invoiceUrl: invoice?.invoiceUrl ?? null, invoiceDueDate: invoice?.dueDate ?? null })
    } catch (error) {
        // The status page still works without the invoice link or reconciliation.
        console.error('[billing] payment lookup failed', error.message, error.cause?.status ?? '')
        return toBilling(row)
    }
}

// The Asaas customer is the person paying (the CPF/CNPJ holder): the barber
// registered in the profile, falling back to the barbershop name.
async function readCustomerName(supabase, barbershopId) {
    const { data, error } = await supabase.from('barbershops').select('name, barber_name').eq('id', barbershopId).maybeSingle()
    if (error) throw new Error('BILLING_READ_FAILED', { cause: error })
    return data?.barber_name?.trim() || data?.name?.trim() || 'Barbearia'
}

// Creates the Asaas customer, or refreshes the name/document of the existing
// one (customers created earlier carried the barbershop name). The refresh is
// best effort: it must never block the owner from subscribing.
async function ensureCustomer(asaas, supabase, { barbershopId, customerId, cpfCnpj, email }) {
    const name = await readCustomerName(supabase, barbershopId)
    if (!customerId) {
        try {
            return (await asaas.createCustomer({ name, cpfCnpj, email: email || undefined, externalReference: barbershopId })).id
        } catch (error) {
            // Asaas refusing the customer is about the CPF/CNPJ the owner typed.
            if (error.message === 'ASAAS_REQUEST_FAILED' && error.cause?.status === 400) throw new Error('PAYMENT_DATA_REJECTED', { cause: error })
            throw error
        }
    }
    try {
        // The e-mail too: without it Asaas cannot send the Pix charges.
        await asaas.updateCustomer(customerId, { name, cpfCnpj, ...(email ? { email } : {}) })
    } catch (error) {
        console.error('[billing] customer update failed', customerId, error.message, error.cause?.status ?? '')
    }
    return customerId
}

// After paying on the Asaas invoice (Pix or card), the owner is sent back to
// the dashboard. Asaas only accepts redirect URLs on the domain registered in
// the account; if it refuses one, subscribing must still work without it.
async function createSubscriptionReturningToApp(asaas, subscription) {
    const successUrl = paymentSuccessUrl(getCheckoutReturnUrl())
    if (!successUrl) return asaas.createSubscription(subscription)
    try {
        return await asaas.createSubscription({ ...subscription, callback: { successUrl, autoRedirect: true } })
    } catch (error) {
        if (error.message !== 'ASAAS_REQUEST_FAILED' || error.cause?.status !== 400) throw error
        console.error('[billing] subscription callback refused; creating without redirect', error.cause?.message ?? '')
        return asaas.createSubscription(subscription)
    }
}

// Canceled but still inside the paid period, paying by card: the owner
// registers the card on the Asaas Checkout and nothing is charged before the
// period ends. The row stays 'canceled' until Asaas reports the subscription
// the checkout created (see linkCheckoutSubscription).
async function startCardReactivation(asaas, row, ids, userId, firstChargeOn, plan) {
    const returnUrl = getCheckoutReturnUrl()
    if (!returnUrl) throw new Error('CARD_CHECKOUT_NOT_CONFIGURED')
    if (ids.asaas_checkout_id) {
        const finished = await closeCheckout(asaas, row.barbershop_id, ids.asaas_checkout_id)
        if (finished) {
            await linkFinishedCheckout(row, ids.asaas_checkout_id, finished)
            throw new Error('CARD_ALREADY_REGISTERED')
        }
        await forgetClosedCheckout(row.barbershop_id, ids.asaas_checkout_id)
    }

    const checkout = await asaas.createCheckout(buildReactivationCheckout({
        barbershopId: row.barbershop_id,
        firstChargeOn,
        returnUrl,
        plan
    }))
    const undo = () => cancelRemoteCheckout(asaas, checkout.id).catch((undoError) => {
        console.error('[billing] orphan Asaas checkout', checkout.id, undoError.message)
    })
    let saved
    try {
        // Only if no other checkout was saved meanwhile (double submit).
        // The old checkout (if any) was forgotten above: expect none.
        saved = await replaceCheckoutIfUnchanged(row.barbershop_id, null, {
            asaas_checkout_id: checkout.id,
            asaas_checkout_created_at: new Date().toISOString()
        })
    } catch (error) {
        await undo()
        throw error
    }
    if (!saved) {
        await undo()
        throw new Error('CHECKOUT_IN_PROGRESS')
    }
    clearBillingAccessCache(userId)
    return { checkoutUrl: checkout.link, firstChargeOn }
}

// A row whose access still runs without a charge: the first charge of a new
// subscription waits for current_period_end. A trial includes its last day
// (same rule as billing_has_access), a canceled paid period does not.
export function remainingFreePeriod(row, today) {
    const stillFree = row.status === 'trial' || isUnbilledActive(row)
        ? row.current_period_end >= today
        : row.status === 'canceled' && row.current_period_end > today
    return stillFree ? { firstChargeOn: row.current_period_end } : null
}

/**
 * Active with nothing charging it (e.g. marked active by the admin without a
 * subscription): access runs until current_period_end and nothing renews it,
 * so the owner must be able to subscribe, charged only when that period ends.
 */
export function isUnbilledActive(row) {
    return row.status === 'active' && !row.has_asaas_subscription && Boolean(row.current_period_end)
}

/**
 * Before a subscription is dropped to start a new checkout: a charge already
 * paid whose webhook has not arrived (e.g. Pix paid seconds ago) is applied
 * and the checkout stops with PAYMENT_ALREADY_RECEIVED, so the owner is never
 * charged twice. When Asaas cannot be read, nothing is dropped.
 */
async function applyPaymentNotSeenYet(asaas, row, subscriptionId, readFreshRow) {
    const payments = await subscriptionPayments(asaas, subscriptionId)
    const missed = missedPaymentEvent(row, subscriptionId, payments)
    if (!missed) return
    const result = await handleWebhookEvent(missed)
    if (result.duplicate) {
        // Already applied: by the status poll a moment ago (the row read here
        // is stale), or long ago with its period taken back later. Only the
        // fresh row tells which: paid and active means stop, else pay again.
        const fresh = await readFreshRow()
        if (!(fresh.status === 'active' && fresh.has_access)) return
    } else if (!result.applied) {
        return
    }
    clearBillingAccessCache()
    throw new Error('PAYMENT_ALREADY_RECEIVED')
}

export async function startCheckout(token, user, { cpfCnpj, billingType, plan = DEFAULT_PLAN }) {
    const chosen = planOf(plan)
    const asaas = requireAsaas()
    const supabase = createUserClient(token)
    const row = await requireOwnerRow(supabase)
    // past_due still inside the tolerance may subscribe again to switch the
    // payment method (e.g. a refused card to Pix) without waiting to be blocked.
    if (row.status === 'exempt' || (row.has_access && !CARD_REACTIVATION_STATUSES.includes(row.status) && row.status !== 'past_due' && !isUnbilledActive(row))) {
        throw new Error('ALREADY_SUBSCRIBED')
    }

    const barbershopId = row.barbershop_id
    const ids = await readAsaasIds(supabase, barbershopId)
    const today = fortalezaToday()
    // Canceled inside the paid period or on a free trial: charge only at its end.
    const freePeriod = remainingFreePeriod(row, today)
    const stillPaid = freePeriod !== null
    const lateWithAccess = row.status === 'past_due' && row.has_access
    // Marked active without a charge, period over but still in the tolerance:
    // keeps access until it pays the charge created today.
    const unbilledInTolerance = !freePeriod && isUnbilledActive(row) && row.has_access
    if (stillPaid && billingType === 'CREDIT_CARD') {
        return startCardReactivation(asaas, row, ids, user.id, freePeriod.firstChargeOn, plan)
    }

    // A card checkout the owner already finished created a subscription that
    // charges: link it instead of creating a second one (double charge).
    if (ids.asaas_checkout_id) {
        const finished = await closeCheckout(asaas, barbershopId, ids.asaas_checkout_id)
        if (finished) {
            await linkFinishedCheckout(row, ids.asaas_checkout_id, finished)
            throw new Error('CARD_ALREADY_REGISTERED')
        }
        await forgetClosedCheckout(barbershopId, ids.asaas_checkout_id)
    }

    // Any previous subscription (pending restart, blocked past_due, expired
    // active) is dropped before creating a new one so only one can ever
    // charge the owner. Already deleted ones (canceled) answer 404, tolerated.
    if (ids.asaas_subscription_id) {
        await applyPaymentNotSeenYet(asaas, row, ids.asaas_subscription_id, () => requireOwnerRow(supabase))
        await deleteRemoteSubscription(asaas, ids.asaas_subscription_id)
    }

    const customerId = await ensureCustomer(asaas, supabase, {
        barbershopId,
        customerId: ids.asaas_customer_id,
        cpfCnpj,
        email: user.email
    })

    const subscription = await createSubscriptionReturningToApp(asaas, {
        customer: customerId,
        billingType,
        value: chosen.price,
        nextDueDate: stillPaid ? freePeriod.firstChargeOn : today,
        cycle: chosen.cycle,
        description: subscriptionDescription(plan),
        externalReference: barbershopId,
        // Since 29/10/2026 Asaas offers Pix Automático on new Pix/boleto
        // subscriptions by default. NAVAL handles one invoice at a time (plan
        // changes, cancel, refunds), so the offer stays off. Card never gets it.
        ...(billingType === 'CREDIT_CARD' ? {} : { pixAutomaticAuthorizationMode: 'DISABLED' })
    })

    // Not saved here means NAVAL would never cancel it: undo it in Asaas so a
    // retry or a concurrent checkout cannot leave extra subscriptions charging.
    const undo = () => deleteRemoteSubscription(asaas, subscription.id).catch((undoError) => {
        console.error('[billing] orphan Asaas subscription', subscription.id, undoError.message)
    })
    let saved
    try {
        saved = await replaceSubscriptionIfUnchanged(barbershopId, ids.asaas_subscription_id ?? null, {
            // Pix or a canceled plan inside its free/paid period is active at once,
            // charged only when that period ends. On Pix the owner pays by hand,
            // so the usual 7-day tolerance after that date applies (on purpose:
            // without it a barber would be blocked the day the trial ends).
            // A late owner switching method keeps the tolerance until paying.
            status: stillPaid || unbilledInTolerance ? 'active' : (lateWithAccess ? 'past_due' : 'pending'),
            asaas_customer_id: customerId,
            asaas_subscription_id: subscription.id,
            billing_type: billingType,
            plan,
            canceled_at: null,
            ...(ids.asaas_checkout_id ? { asaas_checkout_id: null, asaas_checkout_created_at: null } : {})
        })
    } catch (error) {
        await undo()
        throw error
    }
    if (!saved) {
        await undo()
        throw new Error('CHECKOUT_IN_PROGRESS')
    }
    clearBillingAccessCache(user.id)

    // Active right away (Pix reactivation inside the paid period, or an
    // unbilled active plan in its tolerance): the webhook will only see
    // active -> active, so the contract is confirmed now.
    if (stillPaid || unbilledInTolerance) {
        await sendContractConfirmation({ asaas, customerId, billingType, plan, nextChargeOn: stillPaid ? freePeriod.firstChargeOn : today })
    }

    return { checkoutUrl: stillPaid ? null : await openInvoiceUrl(asaas, subscription.id) }
}

function subscriptionDescription(plan) {
    return `Assinatura NAVAL - plano ${planOf(plan).label.toLowerCase()}`
}

// What Asaas charges from the next charge on: price and cycle of the plan.
function planChanges(plan) {
    const chosen = planOf(plan)
    return { value: chosen.price, cycle: chosen.cycle, description: subscriptionDescription(plan), updatePendingPayments: true }
}

/**
 * The subscription's nextDueDate after a plan change. Asaas generates each
 * charge up to 40 days ahead, and nextDueDate is the charge AFTER a generated
 * one, still on the old cycle: monthly -> yearly would charge the yearly price
 * again a month later, yearly -> monthly would charge nothing for a year. With
 * a generated, unpaid charge, the following one moves to the new cycle.
 * Without one, Asaas's own nextDueDate is the next charge and stays.
 */
function nextDueDateFor(pending, plan) {
    return pending ? addMonths(pending.dueDate, planOf(plan).months) : null
}

/**
 * Switches the plan of an active subscription. Nothing is charged or refunded
 * now: the period already paid keeps running and the next charge (including
 * one Asaas already generated and still unpaid) uses the new price and cycle,
 * and the charge after it follows the new cycle.
 * Asaas is checked after the update so NAVAL never records a plan the
 * subscription does not really charge. Any failure after Asaas changed puts
 * it back (PLAN_CHANGE_FAILED); if even that fails, PLAN_CHANGE_UNCERTAIN.
 */
export async function changePlan(token, userId, plan) {
    const asaas = requireAsaas()
    const supabase = createUserClient(token)
    const row = await requireOwnerRow(supabase)
    if (row.status !== 'active') throw new Error('PLAN_CHANGE_NOT_ALLOWED')
    const currentPlan = PLANS[row.plan] ? row.plan : DEFAULT_PLAN
    if (currentPlan === plan) throw new Error('SAME_PLAN')
    const ids = await readAsaasIds(supabase, row.barbershop_id)
    if (!ids.asaas_subscription_id) throw new Error('PLAN_CHANGE_NOT_ALLOWED')

    const subscriptionId = ids.asaas_subscription_id
    const target = planOf(plan)
    let before
    let pending
    try {
        before = await asaas.getSubscription(subscriptionId)
        pending = (await subscriptionPayments(asaas, subscriptionId, 'PENDING'))
            .filter((payment) => payment.dueDate)
            .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0] ?? null
    } catch (error) {
        throw new Error('PLAN_CHANGE_FAILED', { cause: error })
    }
    const nextDueDate = nextDueDateFor(pending, plan)

    // Puts Asaas back as it was: plan of the pending charge and nextDueDate.
    const undo = async () => {
        try {
            await asaas.updateSubscription(subscriptionId, {
                ...planChanges(currentPlan),
                ...(nextDueDate && before?.nextDueDate ? { nextDueDate: before.nextDueDate } : {})
            })
            return true
        } catch (undoError) {
            console.error('[billing] plan change undo failed', subscriptionId, undoError.message)
            return false
        }
    }
    const failWith = async (cause) => {
        throw new Error(await undo() ? 'PLAN_CHANGE_FAILED' : 'PLAN_CHANGE_UNCERTAIN', { cause })
    }

    try {
        await asaas.updateSubscription(subscriptionId, { ...planChanges(plan), ...(nextDueDate ? { nextDueDate } : {}) })
        const remote = await asaas.getSubscription(subscriptionId)
        const applied = Number(remote?.value) === target.price && remote?.cycle === target.cycle
            && (!nextDueDate || remote?.nextDueDate === nextDueDate)
        if (!applied) await failWith(new Error('PLAN_NOT_APPLIED'))
    } catch (error) {
        if (error.message === 'PLAN_CHANGE_FAILED' || error.message === 'PLAN_CHANGE_UNCERTAIN') throw error
        await failWith(error)
    }

    try {
        await updateSubscription(row.barbershop_id, { plan })
    } catch (error) {
        await failWith(error)
    }
    clearBillingAccessCache(userId)
    // The price and the renewal changed: the owner gets the new summary
    // (Decreto 7.962/2013, art. 4º). Best effort, never undoes the change.
    await sendContractConfirmation({
        asaas,
        customerId: ids.asaas_customer_id,
        billingType: row.billing_type,
        plan,
        nextChargeOn: row.current_period_end ?? null,
        planChange: true
    })
    return getBilling(token)
}

export async function cancelSubscription(token, userId) {
    const asaas = requireAsaas()
    const supabase = createUserClient(token)
    const row = await requireOwnerRow(supabase)
    if (!CANCELABLE_STATUSES.includes(row.status)) throw new Error('NOTHING_TO_CANCEL')

    const ids = await readAsaasIds(supabase, row.barbershop_id)
    // Also a card checkout opened from an unbilled active plan: canceling must
    // stop it (or the subscription it created) and forget it, or its webhook
    // would link it later and silently undo the cancellation.
    await stopEveryCharge(asaas, row.barbershop_id, ids)
    await updateSubscription(row.barbershop_id, {
        status: 'canceled',
        canceled_at: new Date().toISOString(),
        ...(ids.asaas_checkout_id ? { asaas_checkout_id: null, asaas_checkout_created_at: null } : {})
    })
    clearBillingAccessCache(userId)
    return getBilling(token)
}

const refundRequestEventId = (paymentId) => `naval-refund-request:${paymentId}`

// Refundable within the 7 days, or later when the owner already asked in time
// and Asaas refused the refund (the right was exercised; only the refund failed).
async function findRefundablePayment(asaas, row, ids) {
    if (row.status === 'exempt' || !ids.asaas_customer_id) return null
    const payments = (await asaas.listCustomerPayments(ids.asaas_customer_id))?.data
    const candidate = firstPaymentCandidate(payments)
    if (!candidate) return null
    if (fortalezaToday() <= candidate.until) return candidate
    return await hasProcessedEvent(refundRequestEventId(candidate.paymentId)) ? candidate : null
}

/**
 * Whether the owner can still give up and get the first payment back
 * (CDC, art. 49; Terms, item 7), and until when.
 * @returns {Promise<{ eligible: false } | { eligible: true, until: string, value: string }>}
 */
export async function getRefundEligibility(token) {
    if (!isBillingConfigured()) return { eligible: false }
    const asaas = createAsaasClient(getAsaasConfig())
    const supabase = createUserClient(token)
    const row = await requireOwnerRow(supabase)
    const ids = await readAsaasIds(supabase, row.barbershop_id)
    const refund = await findRefundablePayment(asaas, row, ids)
    if (!refund) return { eligible: false }
    const value = refund.value.toFixed(2)
    // Already asked: Asaas may still be analysing that refund (the charge
    // stays RECEIVED until it is DONE), so the owner must not ask again.
    if (await hasProcessedEvent(refundRequestEventId(refund.paymentId))) {
        const outcome = refundOutcome(await listRefundsOrNone(asaas, refund.paymentId))
        if (outcome === 'pending') return { eligible: false, pending: true, value }
        if (outcome === 'done') return { eligible: false }
    }
    return { eligible: true, until: refund.until, value }
}

// Unreadable refunds keep the button: asking again re-checks them.
async function listRefundsOrNone(asaas, paymentId) {
    try {
        return (await asaas.listRefunds(paymentId))?.data
    } catch {
        return []
    }
}

// 'done' or 'pending'; a refused or cancelled refund throws REFUND_FAILED.
async function requestRefund(asaas, paymentId) {
    let outcome
    try {
        const payment = await asaas.refundPayment(paymentId)
        outcome = payment?.status === 'REFUNDED' ? 'done' : refundOutcome(payment?.refunds)
        // Accepted without a refund listed: never claim the money went back.
        if (outcome === 'none') outcome = 'pending'
    } catch (error) {
        // e.g. 400 "O estorno dessa cobrança já está em andamento." on a retry.
        outcome = refundOutcome(await listRefundsOrNone(asaas, paymentId))
        if (outcome !== 'done' && outcome !== 'pending') throw new Error('REFUND_FAILED', { cause: error })
    }
    if (outcome === 'failed') throw new Error('REFUND_FAILED', { cause: { message: 'refund cancelled by Asaas' } })
    return outcome
}

/**
 * Withdrawal within 7 days: stops every future charge first, cancels the plan,
 * refunds the first payment in full and ends access today. If Asaas refuses
 * the refund (e.g. not enough balance for a Pix refund) the plan stays
 * canceled and the owner can retry: the payment is still refundable.
 * Only a DONE refund ends access today; one waiting for approval in Asaas
 * comes back as 'pending'.
 * @returns {Promise<{ refundStatus: 'done'|'pending', billing: object }>}
 */
export async function refundFirstPayment(token, userId) {
    const asaas = requireAsaas()
    const supabase = createUserClient(token)
    const row = await requireOwnerRow(supabase)
    const ids = await readAsaasIds(supabase, row.barbershop_id)
    const refund = await findRefundablePayment(asaas, row, ids)
    if (!refund) throw new Error('NOT_REFUNDABLE')

    // Record the request before anything else: if Asaas refuses the refund,
    // a retry after the 7 days is still honoured (see findRefundablePayment).
    await recordEvent({
        id: refundRequestEventId(refund.paymentId),
        event: 'NAVAL_REFUND_REQUESTED',
        paymentId: refund.paymentId,
        subscriptionId: ids.asaas_subscription_id ?? null
    })

    // Order matters: never refund while a subscription can still charge again.
    await stopEveryCharge(asaas, row.barbershop_id, ids)
    await updateSubscription(row.barbershop_id, { status: 'canceled', canceled_at: new Date().toISOString() })
    clearBillingAccessCache(userId)

    const refundStatus = await requestRefund(asaas, refund.paymentId)
    // Waiting for approval in Asaas: the money has not gone back, so access
    // stays until the PAYMENT_REFUNDED webhook takes the paid period back.
    if (refundStatus === 'pending') return { refundStatus, billing: await getBilling(token) }

    // billing_has_access() keeps a canceled plan only while current_period_end > today.
    await updateSubscription(row.barbershop_id, { current_period_end: fortalezaToday() })
    // Now, not only on the webhook: the owner may delete the account before it.
    await trackReferralPayment(row.barbershop_id, { event: 'PAYMENT_REFUNDED', paymentId: refund.paymentId })
    await recordEvent({
        id: `naval-refund:${refund.paymentId}`,
        event: 'NAVAL_FIRST_PAYMENT_REFUND',
        paymentId: refund.paymentId,
        subscriptionId: ids.asaas_subscription_id ?? null
    })
    clearBillingAccessCache(userId)
    return { refundStatus, billing: await getBilling(token) }
}

/**
 * Before an account is deleted: stops every future charge in Asaas (the
 * subscription and any open card checkout). Without the Asaas settings a
 * remote subscription cannot be stopped, so deletion must not go ahead
 * (charging after the account is gone would be an undue charge, CDC art. 42).
 * Asaas keeps its own customer and payment records (fiscal obligations).
 */
export async function stopBillingForAccountDeletion(token) {
    const supabase = createUserClient(token)
    const row = await getOwnerBillingRow(supabase)
    if (!row) return
    const ids = await readAsaasIds(supabase, row.barbershop_id)
    if (!ids.asaas_subscription_id && !ids.asaas_checkout_id) return

    await stopEveryCharge(requireAsaas(), row.barbershop_id, ids)
}

// The tracked subscription, the open card checkout and a subscription that
// checkout may already have created: nothing can charge the owner afterwards.
async function stopEveryCharge(asaas, barbershopId, ids) {
    if (ids.asaas_checkout_id) {
        const finished = await closeCheckout(asaas, barbershopId, ids.asaas_checkout_id)
        if (finished && finished.id !== ids.asaas_subscription_id) await deleteRemoteSubscription(asaas, finished.id)
    }
    if (ids.asaas_subscription_id) await deleteRemoteSubscription(asaas, ids.asaas_subscription_id)
}

/**
 * A subscription NAVAL has not seen may come from a reactivation checkout:
 * Asaas creates it after the owner registers the card and tags it with the
 * checkout id. Attach it to the barbershop waiting for that checkout.
 * @returns {Promise<object|null>} the linked row, or null when it is not ours
 */
async function linkCheckoutSubscription(subscriptionId, contractEmails) {
    if (!isBillingConfigured()) return null
    let remote
    try {
        remote = await createAsaasClient(getAsaasConfig()).getSubscription(subscriptionId)
    } catch (error) {
        if (isNotFound(error)) return null
        throw error
    }
    if (!remote?.checkoutSession || remote.deleted) return null

    const waiting = await findSubscriptionByCheckoutId(remote.checkoutSession)
    if (!waiting) return null
    const unbilledActive = waiting.status === 'active' && !waiting.asaas_subscription_id
    if (!CARD_REACTIVATION_STATUSES.includes(waiting.status) && !unbilledActive) {
        console.error('[billing] checkout subscription for a barbershop not waiting for a card', subscriptionId)
        return null
    }
    const patch = checkoutLinkPatch(remote)
    // Only if the row still points at that checkout: the checkout path may
    // link the same subscription at the same moment (one e-mail, one link).
    if (!(await replaceCheckoutIfUnchanged(waiting.barbershop_id, remote.checkoutSession, patch))) {
        return findSubscriptionByAsaasId(subscriptionId)
    }
    clearBillingAccessCache()
    // Card registered on the reactivation checkout: the new contract starts now.
    contractEmails.push({
        customerId: patch.asaas_customer_id,
        billingType: patch.billing_type,
        plan: patch.plan ?? waiting.plan,
        nextChargeOn: remote.nextDueDate ?? waiting.current_period_end ?? null
    })
    return { ...waiting, ...patch }
}

// The contract e-mail is sent after the webhook is recorded and without
// waiting: its Asaas and Resend calls must not delay the answer to Asaas
// (sendContractConfirmation never throws).
function sendContractEmailsLater(contractEmails) {
    if (contractEmails.length === 0 || !isBillingConfigured()) return
    const asaas = createAsaasClient(getAsaasConfig())
    for (const email of contractEmails) {
        sendContractConfirmation({ asaas, ...email }).catch((error) => {
            console.error('[billing] contract e-mail failed', error.message)
        })
    }
}

/**
 * "Marcar ativa" forgave the first charge of a pending barbershop whose Asaas
 * subscription goes on: the contract starts now, without a payment, so the
 * webhook will never send its confirmation (the next payment is active ->
 * active). Sent in the background; never throws.
 */
export function sendForgivenContractConfirmation({ customerId, billingType, plan, nextChargeOn }) {
    sendContractEmailsLater([{ customerId, billingType, plan, nextChargeOn }])
}

// Totals of the referral links in the admin panel. Best effort: a report must
// never make Asaas redeliver an event that already changed the subscription.
async function trackReferralPayment(barbershopId, { event, paymentId, value }) {
    if (!paymentId) return
    try {
        if (REVERSED_EVENTS.includes(event)) await reverseReferralPayment(paymentId)
        else if (PAID_EVENTS.includes(event) && barbershopId && value > 0) await recordReferralPayment(barbershopId, paymentId, value)
    } catch (error) {
        console.error('[billing] referral payment not recorded', paymentId, error.message, error.cause?.message ?? '')
    }
}

/** Applies an Asaas webhook event once. Unknown subscriptions/events are recorded and ignored. */
export async function handleWebhookEvent(event) {
    if (await hasProcessedEvent(event.id)) return { duplicate: true, applied: false }

    let applied = false
    let barbershopId = null
    const contractEmails = []
    if (event.subscriptionId) {
        let row = await findSubscriptionByAsaasId(event.subscriptionId)
        if (!row) {
            row = await linkCheckoutSubscription(event.subscriptionId, contractEmails)
            applied = Boolean(row)
        }
        barbershopId = row?.barbershop_id ?? null
        let patch = row ? nextStateForEvent(row, event) : null
        // A status change is saved only if the row still has the status read
        // (the status poll or the admin may change it at the same time); on a
        // conflict the event is evaluated again on the fresh row.
        for (let attempt = 0; patch; attempt += 1) {
            // Any patch with a status (even the same one) is guarded: written
            // over a cancel or an admin change saved meanwhile, it would undo it.
            if (!('status' in patch)) {
                await updateSubscription(row.barbershop_id, patch)
                break
            }
            if (await updateSubscriptionIfStatus(row.barbershop_id, row.status, patch)) break
            // Not recorded: Asaas delivers the event again later.
            if (attempt >= 2) throw new Error('BILLING_WRITE_CONFLICT')
            row = await findSubscriptionByAsaasId(event.subscriptionId)
            patch = row ? nextStateForEvent(row, event) : null
        }
        if (patch) {
            clearBillingAccessCache()
            applied = true
            if (patch.status === 'active' && CONTRACT_START_STATUSES.includes(row.status)) {
                contractEmails.push({
                    customerId: row.asaas_customer_id,
                    billingType: patch.billing_type ?? row.billing_type,
                    plan: row.plan,
                    nextChargeOn: patch.current_period_end ?? null
                })
            }
        }
    }
    await trackReferralPayment(barbershopId, event)
    await recordEvent(event)
    sendContractEmailsLater(contractEmails)
    return { duplicate: false, applied }
}
