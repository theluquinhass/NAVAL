import api from './api.js'

// Returns one page of customers (with their return status), the total for
// the search (X-Total-Count) and the size of the "Para chamar" queue.
export async function listCustomers(search = '', { returnStatus, offset } = {}) {
    const params = {}
    if (search) params.search = search
    if (returnStatus) params.returnStatus = returnStatus
    if (offset) params.offset = offset
    const response = await api.get('/customers', { params })
    const customers = response.data.customers
    return {
        customers,
        dueCount: response.data.dueCount ?? 0,
        total: Number(response.headers?.['x-total-count'] ?? customers.length)
    }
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
