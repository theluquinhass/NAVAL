import api from './api.js'

export async function listBarbershops() {
    return (await api.get('/admin/barbershops')).data.barbershops
}

export async function getBarbershop(id) {
    const { data } = await api.get(`/admin/barbershops/${id}`)
    return data
}
