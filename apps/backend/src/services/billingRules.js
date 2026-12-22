// Pure subscription rules (Asaas webhook -> billing_subscriptions row).
// Access itself is decided in SQL by public.billing_has_access().

// Plans offered to the owner. The price is what Asaas charges per cycle; each
// paid charge extends access by `months`.
export const PLANS = Object.freeze({
    monthly: Object.freeze({ price: 35, cycle: 'MONTHLY', months: 1, label: 'Mensal' }),
    semiannual: Object.freeze({ price: 175, cycle: 'SEMIANNUALLY', months: 6, label: 'Semestral' }),
    yearly: Object.freeze({ price: 315, cycle: 'YEARLY', months: 12, label: 'Anual' })
})
export const PLAN_IDS = Object.freeze(Object.keys(PLANS))
export const DEFAULT_PLAN = 'monthly'
export const GRACE_DAYS = 7
export const PAID_EVENTS = ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED']
export const OVERDUE_EVENT = 'PAYMENT_OVERDUE'
// Money that went back to the payer outside the 7-day withdrawal (refund in
// the Asaas panel, card chargeback): the period that charge paid is taken back.
export const REVERSED_EVENTS = ['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE']
// The subscription stopped in Asaas itself (e.g. deleted in the Asaas panel).
export const SUBSCRIPTION_ENDED_EVENTS = ['SUBSCRIPTION_DELETED', 'SUBSCRIPTION_INACTIVATED']
const STORED_BILLING_TYPES = ['CREDIT_CARD', 'PIX']

/** The plan with this id; unknown or missing ids are the monthly plan. */
export function planOf(planId) {
    return PLANS[planId] ?? PLANS[DEFAULT_PLAN]
}

/** Plan id for an Asaas subscription cycle, or null when NAVAL has no such plan. */
export function planIdForCycle(cycle) {
    return PLAN_IDS.find((id) => PLANS[id].cycle === cycle) ?? null
}

/** 'YYYY-MM-DD' + n months, clamped to the last day of the target month. */
export function addMonths(isoDate, months) {
    const [year, month, day] = isoDate.split('-').map(Number)
    const monthIndex = month - 1 + months
    const targetYear = year + Math.floor(monthIndex / 12)
    const targetMonth = (monthIndex % 12) + 1
    const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate()
    const clampedDay = Math.min(day, lastDay)
    return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`
}

/** 'YYYY-MM-DD' + 1 month, clamped to the last day of the target month. */
export function addOneMonth(isoDate) {
    return addMonths(isoDate, 1)
}

/**
 * Months a paid charge pays for. The charge value decides (a monthly charge
 * confirmed after the owner switched to the yearly plan still pays one month);
 * a value no plan has (e.g. a future price) falls back to the row's plan.
 * @param {{ plan?: string|null }} row
 * @param {number|null|undefined} value
 */
export function monthsPaidBy(row, value) {
    const cents = Math.round(Number(value) * 100)
    const byValue = Number.isFinite(cents) && cents > 0
        ? PLAN_IDS.find((id) => PLANS[id].price * 100 === cents)
        : null
    return planOf(byValue ?? row.plan).months
}

function laterDate(a, b) {
    if (!a) return b
    if (!b) return a
    return a > b ? a : b
}

/**
 * Columns to update for a webhook event, or null when the event changes nothing.
 * @param {{ status: string, current_period_end: string|null, billing_type?: string|null, plan?: string|null }} row
 * @param {{ event: string, dueDate?: string|null, billingType?: string|null, value?: number|null }} event
 * @param {string} [nowIso] timestamp for canceled_at
 */
export function nextStateForEvent(row, event, nowIso = new Date().toISOString()) {
    if (row.status === 'exempt') return null

    if (REVERSED_EVENTS.includes(event.event) && event.dueDate) return reversedPaymentPatch(row, event)

    // Same as canceling in the panel: no new charges, access until the period end.
    if (SUBSCRIPTION_ENDED_EVENTS.includes(event.event) && CHARGING_STATUSES.includes(row.status)) {
        return { status: 'canceled', canceled_at: nowIso }
    }

    if (PAID_EVENTS.includes(event.event) && event.dueDate) {
        return {
            status: row.status === 'canceled' ? 'canceled' : 'active',
            current_period_end: laterDate(row.current_period_end, addMonths(event.dueDate, monthsPaidBy(row, event.value))),
            billing_type: STORED_BILLING_TYPES.includes(event.billingType) ? event.billingType : row.billing_type ?? null
        }
    }

    // An overdue charge only matters for the period it would open. When the
    // paid (or admin-granted) period already goes past its due date, the charge
    // is for days already covered and must not block the owner.
    const coveredByPeriod = Boolean(event.dueDate && row.current_period_end && event.dueDate < row.current_period_end)
    if (event.event === OVERDUE_EVENT && row.status === 'active' && !coveredByPeriod) {
        return { status: 'past_due' }
    }

    return null
}

const CHARGING_STATUSES = ['active', 'past_due']

/**
 * A refunded or charged-back charge stops paying for its period: when it is
 * the charge that set the current period end, access goes back to its due
 * date (past_due, with the usual tolerance; a canceled plan stays canceled).
 * A later paid charge keeps its own period (nothing is cut).
 */
function reversedPaymentPatch(row, event) {
    const end = row.current_period_end
    const paidUntil = addMonths(event.dueDate, monthsPaidBy(row, event.value))
    if (!end || end <= event.dueDate || end > paidUntil) return null
    return { status: row.status === 'canceled' ? 'canceled' : 'past_due', current_period_end: event.dueDate }
}

/**
 * Columns an admin status override writes. 'active' must really open access:
 * billing_has_access() needs current_period_end, so a row without a running
 * paid period gets one month from today (never shortened).
 * @param {{ current_period_end?: string|null }} row
 * @param {'active'|'past_due'|'canceled'|'exempt'} status
 * @param {string} today 'YYYY-MM-DD' in America/Fortaleza
 * @param {string} [nowIso] timestamp for canceled_at
 */
export function adminStatusPatch(row, status, today, nowIso = new Date().toISOString()) {
    if (status === 'active') {
        const running = row.current_period_end && row.current_period_end > today
        return { status, current_period_end: running ? row.current_period_end : addOneMonth(today), canceled_at: null }
    }
    if (status === 'canceled') return { status, canceled_at: nowIso }
    return { status }
}

// Free days the admin gives a barbershop (e.g. a referral reward).
export const MIN_FREE_DAYS = 1
export const MAX_FREE_DAYS = 365
// Exempt already pays nothing; past_due must settle the late payment first.
const FREE_DAYS_BLOCKED_STATUSES = ['exempt', 'past_due']

/** 'YYYY-MM-DD' + n days (UTC calendar math, no time zone drift). */
export function addDays(isoDate, days) {
    const date = new Date(`${isoDate}T00:00:00Z`)
    date.setUTCDate(date.getUTCDate() + days)
    return date.toISOString().slice(0, 10)
}

/**
 * What giving `days` free days does to a subscription. Access never shrinks:
 * - active (paying): the period and the next Asaas charge move `days` later
 *   (postponeCharges, when there is an Asaas subscription);
 * - trial still running / canceled with access left: the end moves `days` later;
 * - anything else (pending, ended trial or cancellation): a trial of `days`
 *   days from today, dropping any Asaas subscription still attached
 *   (dropSubscription).
 * billing_has_access(): trial includes current_period_end, canceled excludes it.
 * @param {{ status: string, current_period_end?: string|null, asaas_subscription_id?: string|null,
 *   asaas_checkout_id?: string|null, asaas_checkout_created_at?: string|null }} row
 * @param {number} days integer between MIN_FREE_DAYS and MAX_FREE_DAYS
 * @param {string} today 'YYYY-MM-DD' in America/Fortaleza
 * @returns {{ patch: object, postponeCharges: boolean, dropSubscription: boolean }}
 */
export function adminFreeDaysPlan(row, days, today) {
    if (FREE_DAYS_BLOCKED_STATUSES.includes(row.status)) throw new Error('FREE_DAYS_NOT_ALLOWED')
    // A card checkout already scheduled its first charge for the current end.
    if (isCheckoutOpen(row)) throw new Error('FREE_DAYS_CHECKOUT_OPEN')
    const end = row.current_period_end ?? null

    if (row.status === 'active' && end) {
        return {
            patch: { current_period_end: addDays(end, days) },
            postponeCharges: Boolean(row.asaas_subscription_id),
            dropSubscription: false
        }
    }
    if (row.status === 'trial' && end && end >= today) {
        return { patch: { current_period_end: addDays(end, days) }, postponeCharges: false, dropSubscription: false }
    }
    if (row.status === 'canceled' && end && end > today) {
        return { patch: { current_period_end: addDays(end, days) }, postponeCharges: false, dropSubscription: false }
    }

    // Starts today: the last free day is today + days - 1. Any Asaas
    // subscription still attached would keep charging during the trial.
    const dropSubscription = Boolean(row.asaas_subscription_id)
    return {
        patch: {
            status: 'trial',
            current_period_end: addDays(today, days - 1),
            canceled_at: null,
            ...(dropSubscription ? { asaas_subscription_id: null } : {})
        },
        postponeCharges: false,
        dropSubscription
    }
}

// Asaas payment status -> the webhook event that would have announced it.
const PAID_PAYMENT_EVENTS = {
    CONFIRMED: 'PAYMENT_CONFIRMED',
    RECEIVED: 'PAYMENT_RECEIVED',
    RECEIVED_IN_CASH: 'PAYMENT_RECEIVED'
}

/**
 * Webhook-shaped event for the newest paid payment that still extends the paid
 * period, or null. Lets the status check recover a webhook that never arrived;
 * payments already counted (period end >= due date + 1 month) are ignored so an
 * old paid month cannot turn a past_due subscription back into active. One
 * month (the shortest plan) on purpose: with the row's plan, a monthly charge
 * paid before a switch to the yearly plan would look unpaid for a year.
 * @param {{ current_period_end: string|null }} row
 * @param {string} subscriptionId
 * @param {Array<{ id: string, status: string, dueDate?: string, billingType?: string }>|null} payments
 */
export function missedPaymentEvent(row, subscriptionId, payments) {
    const paidUntil = row.current_period_end ?? ''
    const missed = (payments ?? []).filter((payment) =>
        PAID_PAYMENT_EVENTS[payment.status]
        && typeof payment.id === 'string'
        && /^\d{4}-\d{2}-\d{2}$/.test(payment.dueDate ?? '')
        && addOneMonth(payment.dueDate) > paidUntil
    )
    if (missed.length === 0) return null

    const latest = missed.reduce((newest, payment) => (payment.dueDate > newest.dueDate ? payment : newest))
    const event = PAID_PAYMENT_EVENTS[latest.status]
    return {
        id: `reconcile:${latest.id}:${event}`,
        event,
        paymentId: latest.id,
        subscriptionId,
        dueDate: latest.dueDate,
        billingType: latest.billingType ?? null,
        value: typeof latest.value === 'number' ? latest.value : null
    }
}

// 96x96 "N" mark shown next to the item on the Asaas Checkout (required field).
const CHECKOUT_ITEM_IMAGE = 'iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAMAAADVRocKAAAAt1BMVEX///8cGxo0LSBqVS+kgD7QoErgrE5HOyXBlUYjIByXdjsqJh6BZTUgHhu9kkViTy2QcTmffD1PQSfeqk2LbTdJPSYuKR9PQSiphECZeDt6YDMfHRujfz4/NSMmIh3Jm0jbqU1WRik4LyFoUy5ZSCqcejw6MSJfTCwsJx7Pn0pnUi6thkFQQijap0zGmUd4XzKIazdTRCmviEGbeTzUo0t3XjJMPieGaTZEOSUzLCAwKh+3jkNzWzH9+12RAAAAAXRSTlMAQObYZgAAAf1JREFUaN7t2mlTwjAQBmC2x7blEijgAVZBxBPxxPP//y4nKbSFQSYNeR3LuN/YMvvMpCUlm5RKy0FbR2lDbF99o2Gq/A+EyfLrCNP1VwXz9ZcFRP2sgKmfCqj6iYAGcPXnAhpA1pdC4QFsfaKdBizbcVkhXMe2NADPVym+CN/LCQTlPOVFlIM8QEVpbFZGqqIOBBr1md1AGcg9PvNRUgU8vfrMniKQ6/nJhq8GWLr1mS0lwNYHbCXA0QccJUDrGY3DVQL06zP/A8UEqnG2Vk8ye8lXGyaAZiv+fXrhItPudGXG2j8wNESHMt9OE+ERUa9v8B4ci3x0kiZOI2qZvMkDeWGQyQzpzCQwokhcOU8z4/Vzoj7QuSCiSxcIXIl3+jUQiN+4N0CAb4loOAECd+JGT4EA3xNRrw4EQi+dMSAA13vJjIEBeJrMGCBgMiaiByDAj2KQnoCA/GslZgwY8NyNZwwYwH2SMwYO4JF4WU6AgJxWX4AAN8SMEQGBcCa/ZhQYLC2r/JpxYEzdMPOxahoQL7PXjBC+mQSarXeZ/pilq9vPnkGgmlz4SpNfhu+BcvwNAL4IhC9j4QtxeCsB3gzBt3PgDSl8Sw3eFMS3NfGNWcK3lk3FDgDF38PBA8XfCdyB3Vj8hjV+yx1/aAB/7AF/cAN/9OQXDs9gjv98A5xzck4M7geMAAAAAElFTkSuQmCC'

/**
 * Where Asaas sends the owner after a successful payment: the API route that
 * redirects to the dashboard. returnUrl is getCheckoutReturnUrl() (or null).
 * @param {string|null} returnUrl
 */
export function paymentSuccessUrl(returnUrl) {
    return returnUrl ? `${returnUrl}/paid` : null
}

/**
 * Asaas Checkout that only registers the card: the recurring subscription it
 * creates charges for the first time on firstChargeOn (end of the paid period).
 * @param {{ barbershopId: string, firstChargeOn: string, returnUrl: string, plan?: string }} input
 */
// The Asaas Checkout lives this long; after it (plus a margin for the owner
// finishing at the last minute) an unfinished checkout is gone.
export const CHECKOUT_MINUTES = 60
const CHECKOUT_MARGIN_MINUTES = 10

/** Whether the row's card checkout may still be finished by the owner. */
export function isCheckoutOpen(row, now = Date.now()) {
    if (!row?.asaas_checkout_id || !row.asaas_checkout_created_at) return false
    return Date.parse(row.asaas_checkout_created_at) + (CHECKOUT_MINUTES + CHECKOUT_MARGIN_MINUTES) * 60_000 > now
}

export function buildReactivationCheckout({ barbershopId, firstChargeOn, returnUrl, plan = DEFAULT_PLAN }) {
    const chosen = planOf(plan)
    return {
        billingTypes: ['CREDIT_CARD'],
        chargeTypes: ['RECURRENT'],
        minutesToExpire: CHECKOUT_MINUTES,
        externalReference: barbershopId,
        // Card saved: dashboard. Gave up: back to the billing tab to try again.
        callback: { successUrl: paymentSuccessUrl(returnUrl), cancelUrl: returnUrl },
        items: [{
            name: 'Assinatura NAVAL',
            description: `Plano ${chosen.label.toLowerCase()}`,
            quantity: 1,
            value: chosen.price,
            imageBase64: CHECKOUT_ITEM_IMAGE
        }],
        subscription: { cycle: chosen.cycle, nextDueDate: firstChargeOn }
    }
}

/**
 * Columns that attach a subscription created by the reactivation checkout to
 * its barbershop. Access keeps running until current_period_end, which the
 * first paid charge extends.
 * @param {{ id: string, customer: string, billingType?: string, cycle?: string }} subscription
 */
export function checkoutLinkPatch(subscription) {
    const plan = planIdForCycle(subscription.cycle)
    return {
        status: 'active',
        ...(plan ? { plan } : {}),
        asaas_subscription_id: subscription.id,
        asaas_customer_id: subscription.customer,
        billing_type: STORED_BILLING_TYPES.includes(subscription.billingType) ? subscription.billingType : 'CREDIT_CARD',
        canceled_at: null,
        asaas_checkout_id: null,
        asaas_checkout_created_at: null
    }
}

// Right of withdrawal (CDC, art. 49): 7 days. NAVAL refunds the first payment
// of the account in full when the owner gives up within that period.
export const WITHDRAWAL_DAYS = 7
const PAID_STATUSES = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH']
// Money that already left (or is leaving) the paid state: refunds and chargebacks.
const REVERSED_STATUS = /^(REFUND|CHARGEBACK|AWAITING_CHARGEBACK)/

function latestDate(...dates) {
    return dates.filter(Boolean).map((date) => String(date).slice(0, 10)).sort().at(-1) ?? null
}

/**
 * The payment the owner may get back by giving up, or null. Only the very
 * first paid charge of the Asaas customer qualifies (a returning customer has
 * no new withdrawal), and only within 7 days counted from the latest of its
 * creation, payment and confirmation dates (the reading most favorable to the
 * consumer).
 * @param {Array<{ id: string, status: string, value: number, dateCreated?: string, paymentDate?: string, confirmedDate?: string, clientPaymentDate?: string, deleted?: boolean }>} payments
 * @param {string} today 'YYYY-MM-DD' in America/Fortaleza
 * @returns {{ paymentId: string, value: number, paidOn: string, until: string }|null}
 */
/**
 * The only settled payment, still paid (not refunded), with its withdrawal
 * deadline, regardless of today. null when there is not exactly one.
 */
export function firstPaymentCandidate(payments) {
    const settled = (payments ?? []).filter((payment) => !payment.deleted
        && (PAID_STATUSES.includes(payment.status) || REVERSED_STATUS.test(payment.status ?? '')))
    if (settled.length !== 1) return null

    const [payment] = settled
    if (!PAID_STATUSES.includes(payment.status)) return null
    const paidOn = latestDate(payment.dateCreated, payment.paymentDate, payment.confirmedDate, payment.clientPaymentDate)
    if (!paidOn) return null
    return { paymentId: payment.id, value: Number(payment.value), paidOn, until: addDays(paidOn, WITHDRAWAL_DAYS) }
}

export function firstPaymentRefund(payments, today) {
    const candidate = firstPaymentCandidate(payments)
    return candidate && today <= candidate.until ? candidate : null
}

// Refund statuses still waiting (https://docs.asaas.com): the money has not
// gone back yet. Only DONE means it did.
const REFUND_WAITING_STATUSES = ['PENDING', 'AWAITING_CRITICAL_ACTION_AUTHORIZATION', 'AWAITING_CUSTOMER_EXTERNAL_AUTHORIZATION']

/**
 * Where the refunds of a charge stand: 'done' once one is DONE, 'failed' when
 * every one was CANCELLED, 'none' when there is none, else 'pending' (waiting,
 * or a status NAVAL does not know yet: never taken as money returned).
 * @param {Array<{ status?: string }>|undefined} refunds
 * @returns {'done'|'pending'|'failed'|'none'}
 */
export function refundOutcome(refunds) {
    const statuses = (refunds ?? []).map((refund) => refund?.status)
    if (statuses.length === 0) return 'none'
    if (statuses.includes('DONE')) return 'done'
    if (statuses.some((status) => REFUND_WAITING_STATUSES.includes(status))) return 'pending'
    return statuses.every((status) => status === 'CANCELLED') ? 'failed' : 'pending'
}
