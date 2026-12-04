import api from './api.js'

// Returns the page of customers (with their return status) and the size of
// the "Para chamar" queue for the same search.
export async function listCustomers(search = '', { returnStatus } = {}) {
    const params = {}
    if (search) params.search = search
    if (returnStatus) params.returnStatus = returnStatus
    const { data } = await api.get('/customers', { params })
    return { customers: data.customers, dueCount: data.dueCount ?? 0 }
}

export async function createCustomer(payload) {
    return (await api.post('/customers', payload)).data.customer
}

export async function updateCustomer(id, payload) {
    return (await api.put(`/customers/${encodeURIComponent(id)}`, payload)).data.customer
}

export async function getCustomerDetails(id) {
    return (await api.get(`/customers/${encodeURIComponent(id)}`)).data
}

export async function setCustomerOptOut(id, remindersOptOut) {
    return (await api.patch(`/customers/${encodeURIComponent(id)}`, { remindersOptOut })).data.customer
}

export async function recordCustomerReminder(id, payload) {
    return (await api.post(`/customers/${encodeURIComponent(id)}/reminders`, payload)).data.reminder
}

// Erases the customer; past appointments stay without name and phone.
export async function deleteCustomer(id) {
    await api.delete(`/customers/${encodeURIComponent(id)}`)
}
