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
