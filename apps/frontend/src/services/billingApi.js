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
