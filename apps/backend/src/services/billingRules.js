// Pure subscription rules (Asaas webhook -> billing_subscriptions row).
// Access itself is decided in SQL by public.billing_has_access().

export const SUBSCRIPTION_PRICE = 35
export const GRACE_DAYS = 7
export const PAID_EVENTS = ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED']
export const OVERDUE_EVENT = 'PAYMENT_OVERDUE'
const STORED_BILLING_TYPES = ['CREDIT_CARD', 'PIX']

/** 'YYYY-MM-DD' + 1 month, clamped to the last day of the target month. */
export function addOneMonth(isoDate) {
    const [year, month, day] = isoDate.split('-').map(Number)
    const targetYear = month === 12 ? year + 1 : year
    const targetMonth = month === 12 ? 1 : month + 1
    const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate()
    const clampedDay = Math.min(day, lastDay)
    return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`
}

function laterDate(a, b) {
    if (!a) return b
    if (!b) return a
    return a > b ? a : b
}

/**
 * Columns to update for a webhook event, or null when the event changes nothing.
 * @param {{ status: string, current_period_end: string|null, billing_type?: string|null }} row
 * @param {{ event: string, dueDate?: string|null, billingType?: string|null }} event
 */
export function nextStateForEvent(row, event) {
    if (row.status === 'exempt') return null

    if (PAID_EVENTS.includes(event.event) && event.dueDate) {
        return {
            status: row.status === 'canceled' ? 'canceled' : 'active',
            current_period_end: laterDate(row.current_period_end, addOneMonth(event.dueDate)),
            billing_type: STORED_BILLING_TYPES.includes(event.billingType) ? event.billingType : row.billing_type ?? null
        }
    }

    if (event.event === OVERDUE_EVENT && row.status === 'active') {
        return { status: 'past_due' }
    }

    return null
}
