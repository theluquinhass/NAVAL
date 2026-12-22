import api from './api.js'

export async function getBilling() {
    return (await api.get('/billing')).data.billing
}

export async function startCheckout(payload) {
    return (await api.post('/billing/checkout', payload)).data
}

// Switches the plan from the next charge on; answers the updated billing.
export async function changePlan(plan) {
    return (await api.post('/billing/plan', { plan })).data.billing
}

export async function cancelSubscription() {
    return (await api.post('/billing/cancel')).data.billing
}

// Withdrawal within 7 days: { eligible, until, value }, or { eligible: false,
// pending: true, value } while a refund already asked is in analysis.
export async function getRefundEligibility() {
    return (await api.get('/billing/refund')).data.refund
}

// { billing, refundStatus }: 'done' (money returned) or 'pending' (Asaas is
// still analysing the refund).
export async function requestRefund() {
    const { billing, refundStatus } = (await api.post('/billing/refund')).data
    return { billing, refundStatus }
}
