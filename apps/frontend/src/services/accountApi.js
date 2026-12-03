import api from './api.js'

// Data rights of the owner: available even when the subscription is blocked.

export async function exportAccount() {
    return (await api.get('/account/export')).data.export
}

export async function deleteAccount(confirmation) {
    await api.delete('/account', { data: { confirmation } })
}
