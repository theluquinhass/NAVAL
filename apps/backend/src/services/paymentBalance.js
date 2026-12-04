import { sumCents, toCents } from './money.js'

/**
 * Net amount still paid (payments minus their refunds), in cents.
 * @param {Array<{ amount: string|number, refunds?: Array<{ amount: string|number }> }>|null} payments
 */
export function netPaidCents(payments) {
    return (payments ?? []).reduce(
        (total, payment) => total + toCents(payment.amount) - sumCents(payment.refunds ?? [], 'amount'),
        0
    )
}

/**
 * Confirmed appointments with nothing paid yet (a fully refunded one counts as
 * unpaid again). The embedded payments are dropped from the result.
 */
export function unpaidAppointments(rows) {
    return (rows ?? [])
        .filter((row) => row.status === 'confirmed' && netPaidCents(row.payments) <= 0)
        .map(({ payments: _payments, ...row }) => row)
}
