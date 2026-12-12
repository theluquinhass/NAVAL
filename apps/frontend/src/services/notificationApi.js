import api from './api.js'

/** Bookings made through the public link since `since` (null on the first call). */
export async function getNewBookings(since) {
    const params = since ? { since } : {}
    return (await api.get('/notifications/bookings', { params })).data
}

export async function getNotificationSettings() {
    return (await api.get('/profile/notifications')).data.settings
}

export async function saveNotificationSettings(settings) {
    return (await api.put('/profile/notifications', settings)).data.settings
}

/** VAPID public key of the server, or null when push is off. */
export async function getPushPublicKey() {
    return (await api.get('/notifications/push/public-key')).data.publicKey ?? null
}

/** Saves this device (PushSubscription.toJSON()). */
export async function savePushSubscription(subscription) {
    await api.post('/notifications/push/subscriptions', subscription)
}

export async function deletePushSubscription(endpoint) {
    await api.delete('/notifications/push/subscriptions', { data: { endpoint } })
}

export async function sendTestPush(endpoint) {
    await api.post('/notifications/push/test', { endpoint })
}
