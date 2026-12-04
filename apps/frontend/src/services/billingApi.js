import api from './api.js'

export async function getBilling() {
    return (await api.get('/billing')).data.billing
}

export async function startCheckout(payload) {
    return (await api.post('/billing/checkout', payload)).data
}

export async function cancelSubscription() {
    return (await api.post('/billing/cancel')).data.billing
}

// Withdrawal within 7 days: { eligible, until, value }.
export async function getRefundEligibility() {
    return (await api.get('/billing/refund')).data.refund
}

export async function requestRefund() {
    return (await api.post('/billing/refund')).data.billing
}
