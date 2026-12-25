import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./api.js', () => ({ default: { get: vi.fn() } }))

const { default: api } = await import('./api.js')
const { listCustomers } = await import('./customersApi.js')

describe('listCustomers', () => {
    beforeEach(() => {
        api.get.mockReset()
    })

    it('devolve o total do cabeçalho X-Total-Count', async () => {
        api.get.mockResolvedValue({ data: { customers: [{ id: '1' }], dueCount: 0 }, headers: { 'x-total-count': '730' } })

        const result = await listCustomers('', {})

        expect(api.get).toHaveBeenCalledWith('/customers', { params: {} })
        expect(result).toEqual({ customers: [{ id: '1' }], dueCount: 0, total: 730 })
    })

    it('pede a página seguinte pelo offset', async () => {
        api.get.mockResolvedValue({ data: { customers: [], dueCount: 2 }, headers: {} })

        const result = await listCustomers('ana', { returnStatus: 'due', offset: 500 })

        expect(api.get).toHaveBeenCalledWith('/customers', { params: { search: 'ana', returnStatus: 'due', offset: 500 } })
        expect(result.total).toBe(0)
    })
})
