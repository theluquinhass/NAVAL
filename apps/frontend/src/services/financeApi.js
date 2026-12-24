import api from './api.js'

function params(from, to) {
    return { params: { from, to } }
}

export async function getFinanceOverview(from, to) {
    return (await api.get('/finance/overview', params(from, to))).data
}

export async function getFinanceSummary(from, to) {
    return (await api.get('/finance/summary', params(from, to))).data.summary
}

// A page of the period's list (newest first) and how many rows it has in all.
async function listPage(path, key, from, to, offset) {
    const response = await api.get(path, { params: { from, to, offset } })
    return { rows: response.data[key], total: Number(response.headers?.['x-total-count'] ?? response.data[key].length) }
}

export async function listPayments(from, to, { offset = 0 } = {}) {
    return listPage('/finance/payments', 'payments', from, to, offset)
}

export async function createPayment(payload) {
    return (await api.post('/finance/payments', payload)).data.payment
}

export async function createRefund(payload) {
    return (await api.post('/finance/refunds', payload)).data.refund
}

export async function listExpenses(from, to, { offset = 0 } = {}) {
    return listPage('/finance/expenses', 'expenses', from, to, offset)
}

export async function createExpense(payload) {
    return (await api.post('/finance/expenses', payload)).data.expense
}

export async function updateExpense(id, payload) {
    return (await api.put(`/finance/expenses/${encodeURIComponent(id)}`, payload)).data.expense
}

export async function listCategories() {
    return (await api.get('/finance/categories')).data.categories
}

export async function createCategory(payload) {
    return (await api.post('/finance/categories', payload)).data.category
}

export async function updateCategory(id, payload) {
    return (await api.put(`/finance/categories/${encodeURIComponent(id)}`, payload)).data.category
}

export async function deleteCategory(id) {
    await api.delete(`/finance/categories/${encodeURIComponent(id)}`)
}
