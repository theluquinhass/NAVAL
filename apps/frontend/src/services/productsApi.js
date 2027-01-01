import api from './api.js'

export async function listProducts() {
    return (await api.get('/products')).data.products
}

export async function createProduct(payload) {
    return (await api.post('/products', payload)).data.product
}

export async function updateProduct(id, payload) {
    return (await api.put(`/products/${id}`, payload)).data.product
}

export async function setProductActive(id, isActive) {
    return (await api.patch(`/products/${id}/active`, { isActive })).data.product
}

export async function deleteProduct(id) {
    await api.delete(`/products/${id}`)
}

// A page of the stock history (newest first) and how many movements it has in all.
export async function listMovements(productId, { offset = 0 } = {}) {
    const params = { ...(productId ? { productId } : {}), ...(offset ? { offset } : {}) }
    const response = await api.get('/products/movements', { params })
    const movements = response.data.movements
    return { movements, total: Number(response.headers?.['x-total-count'] ?? movements.length) }
}

export async function recordMovement(payload) {
    return (await api.post('/products/movements', payload)).data.movement
}

export async function listSales(from, to) {
    return (await api.get('/products/sales', { params: { from, to } })).data.sales
}

// The period summary (its counts are the full list sizes) and one page of each list.
export async function getProductFinanceOverview(from, to, { offset = 0 } = {}) {
    const params = { from, to, ...(offset ? { offset } : {}) }
    return (await api.get('/products/finance/overview', { params })).data
}

export async function createSale(payload) {
    return (await api.post('/products/sales', payload)).data
}

export async function refundSale(id, payload) {
    return (await api.post(`/products/sales/${id}/refund`, payload)).data
}
