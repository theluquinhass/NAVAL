// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../services/customersApi.js', () => ({ listCustomers: vi.fn() }))

const customersApi = await import('../../services/customersApi.js')
const { default: DueCustomersHint } = await import('./DueCustomersHint.jsx')

const due = (id, name, days) => ({ id, name, daysSinceVisit: days, returnStatus: 'due' })

function renderHint() {
    return render(<MemoryRouter><DueCustomersHint /></MemoryRouter>)
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('Início – clientes para chamar num dia parado', () => {
    it('mostra até 3 clientes que passaram do retorno e leva ao filtro "Para chamar"', async () => {
        customersApi.listCustomers.mockResolvedValue({ customers: [due('1', 'Ana', 42), due('2', 'Bruno', 35), due('3', 'Caio', 31), due('4', 'Davi', 30)], dueCount: 4 })
        renderHint()

        expect(await screen.findByText('4 clientes passaram do tempo de voltar')).toBeTruthy()
        expect(screen.getByText('Ana')).toBeTruthy()
        expect(screen.getByText('há 42 dias')).toBeTruthy()
        expect(screen.queryByText('Davi')).toBeNull()
        expect(screen.getByRole('link', { name: 'Chamar de volta' }).getAttribute('href')).toBe('/dashboard/customers?filtro=chamar')
        expect(customersApi.listCustomers).toHaveBeenCalledWith('', { returnStatus: 'due' })
    })

    it('fala no singular com um cliente', async () => {
        customersApi.listCustomers.mockResolvedValue({ customers: [due('1', 'Ana', 42)], dueCount: 1 })
        renderHint()
        expect(await screen.findByText('1 cliente passou do tempo de voltar')).toBeTruthy()
    })

    it('não mostra nada sem ninguém para chamar ou se a busca falhar', async () => {
        customersApi.listCustomers.mockResolvedValueOnce({ customers: [], dueCount: 0 })
        const { container, unmount } = renderHint()
        await vi.waitFor(() => expect(customersApi.listCustomers).toHaveBeenCalled())
        expect(container.textContent).toBe('')
        unmount()

        customersApi.listCustomers.mockRejectedValueOnce(new Error('offline'))
        const second = renderHint()
        await vi.waitFor(() => expect(customersApi.listCustomers).toHaveBeenCalledTimes(2))
        expect(second.container.textContent).toBe('')
    })
})
