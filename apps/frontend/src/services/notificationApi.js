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
