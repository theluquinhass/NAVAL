import api from './api.js'

// { required: { terms: '2026-12-15' }, pending: ['terms'] }
export async function getLegalAcceptances() {
    return (await api.get('/legal/acceptances')).data
}

export async function acceptLegalDocuments(acceptances) {
    return (await api.post('/legal/acceptances', { acceptances })).data
}
