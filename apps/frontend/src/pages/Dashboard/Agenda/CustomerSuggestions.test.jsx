// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/customersApi.js', () => ({ listCustomers: vi.fn() }))

const customersApi = await import('../../../services/customersApi.js')
const { default: CustomerSuggestions } = await import('./CustomerSuggestions.jsx')

const ANA = { id: 'c1', name: 'Ana Souza', phone: '(85) 99999-1234' }
const ANDRE = { id: 'c2', name: 'André Lima', phone: '(85) 98888-0000' }

afterEach(() => {
    vi.clearAllMocks()
})

describe('Sugestão de clientes no novo agendamento', () => {
    it('busca a partir de 2 letras e preenche nome e telefone ao tocar', async () => {
        customersApi.listCustomers.mockResolvedValue({ customers: [ANA, ANDRE], dueCount: 0 })
        const onPick = vi.fn()
        render(<CustomerSuggestions query="An" onPick={onPick} />)

        fireEvent.click(await screen.findByRole('button', { name: 'Usar Ana Souza, (85) 99999-1234' }))
        expect(customersApi.listCustomers).toHaveBeenCalledWith('An')
        expect(onPick).toHaveBeenCalledWith(ANA)
    })

    it('não busca com menos de 2 letras', async () => {
        render(<CustomerSuggestions query="A" onPick={vi.fn()} />)
        await act(() => new Promise((resolve) => setTimeout(resolve, 400)))
        expect(customersApi.listCustomers).not.toHaveBeenCalled()
        expect(screen.queryByRole('button')).toBeNull()
    })

    it('mostra no máximo 5 clientes', async () => {
        const many = Array.from({ length: 8 }, (_, index) => ({ id: `c${index}`, name: `Bruno ${index}`, phone: `(85) 9000${index}-0000` }))
        customersApi.listCustomers.mockResolvedValue({ customers: many, dueCount: 0 })
        render(<CustomerSuggestions query="Bruno" onPick={vi.fn()} />)

        expect(await screen.findAllByRole('button')).toHaveLength(5)
    })

    it('ignora a resposta de uma busca antiga', async () => {
        let resolveOld
        customersApi.listCustomers
            .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve }))
            .mockResolvedValueOnce({ customers: [ANDRE], dueCount: 0 })
        const { rerender } = render(<CustomerSuggestions query="An" onPick={vi.fn()} />)
        await act(() => new Promise((resolve) => setTimeout(resolve, 400)))

        rerender(<CustomerSuggestions query="And" onPick={vi.fn()} />)
        expect(await screen.findByRole('button', { name: /André Lima/ })).toBeTruthy()
        await act(async () => resolveOld({ customers: [ANA], dueCount: 0 }))
        expect(screen.queryByRole('button', { name: /Ana Souza/ })).toBeNull()
    })

    it('sem resultado ou com erro na busca, não mostra nada e o formulário segue', async () => {
        customersApi.listCustomers.mockRejectedValue(new Error('offline'))
        render(<CustomerSuggestions query="Zé" onPick={vi.fn()} />)
        await act(() => new Promise((resolve) => setTimeout(resolve, 400)))
        expect(screen.queryByRole('button')).toBeNull()
    })
})
