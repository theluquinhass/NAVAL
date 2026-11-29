import api from './api.js'

export function updateProfile(payload) {
    return api.put('/profile', payload).then((response) => response.data.profile)
}

export async function getReturnReminderSettings() {
    return (await api.get('/profile/return-reminder')).data.settings
}

export async function updateReturnReminderSettings(payload) {
    return (await api.put('/profile/return-reminder', payload)).data.settings
}
