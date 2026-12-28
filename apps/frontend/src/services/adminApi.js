import api from './api.js'

export async function listBarbershops() {
    return (await api.get('/admin/barbershops')).data.barbershops
}

export async function getBarbershop(id) {
    const { data } = await api.get(`/admin/barbershops/${id}`)
    return data
}

export async function updateBillingStatus(barbershopId, status) {
    const { data } = await api.patch(`/admin/billing/${barbershopId}`, { status })
    return data
}

export async function grantFreeDays(barbershopId, days) {
    const { data } = await api.post(`/admin/billing/${barbershopId}/free-days`, { days })
    return data
}

export async function removeBookingImage(barbershopId, kind) {
    const { data } = await api.delete(`/admin/barbershops/${barbershopId}/images/${kind}`)
    return data
}

export async function listReferrals() {
    return (await api.get('/admin/referrals')).data.links
}

export async function createReferral(name) {
    return (await api.post('/admin/referrals', { name })).data.link
}

export async function getReferral(id) {
    return (await api.get(`/admin/referrals/${id}`)).data
}

export async function setReferralActive(id, active) {
    return (await api.patch(`/admin/referrals/${id}`, { active })).data.link
}
