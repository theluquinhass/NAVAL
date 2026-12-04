// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../services/legalApi.js', () => ({
    getLegalAcceptances: vi.fn(),
    acceptLegalDocuments: vi.fn()
}))

const legalApi = await import('../../services/legalApi.js')
const { default: LegalGate } = await import('./LegalGate.jsx')
const { resetLegalGateCache } = await import('./legalGateState.js')

function renderGate(userId = 'user-1') {
    return render(<LegalGate userId={userId}><p>Painel</p></LegalGate>)
}

afterEach(() => {
    vi.clearAllMocks()
    resetLegalGateCache()
})

describe('LegalGate', () => {
    it('mostra o painel quando não há documento pendente e não consulta de novo na mesma aba', async () => {
        legalApi.getLegalAcceptances.mockResolvedValue({ required: {}, pending: [] })
        const { unmount } = renderGate()
        expect(await screen.findByText('Painel')).toBeTruthy()
        unmount()

        renderGate()
        expect(screen.getByText('Painel')).toBeTruthy()
        expect(legalApi.getLegalAcceptances).toHaveBeenCalledTimes(1)
    })

    it('pede o aceite da versão atual antes de liberar o painel', async () => {
        legalApi.getLegalAcceptances.mockResolvedValue({ required: { terms: '2026-12-15', privacy: '2026-12-20' }, pending: ['terms', 'privacy'] })
        legalApi.acceptLegalDocuments.mockResolvedValue({ required: { terms: '2026-12-15', privacy: '2026-12-20' }, pending: [] })
        renderGate()

        expect(await screen.findByRole('heading', { name: 'Antes de continuar' })).toBeTruthy()
        expect(screen.getByRole('link', { name: 'Termos de Uso' }).getAttribute('href')).toBe('/termos')
        expect(screen.getByRole('link', { name: 'Política de Privacidade' }).getAttribute('href')).toBe('/privacidade')
        expect(screen.queryByText('Painel')).toBeNull()

        fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
        expect((await screen.findByRole('alert')).textContent).toContain('Marque a caixa')
        expect(legalApi.acceptLegalDocuments).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole('checkbox'))
        fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))

        expect(await screen.findByText('Painel')).toBeTruthy()
        expect(legalApi.acceptLegalDocuments).toHaveBeenCalledWith({ terms: '2026-12-15', privacy: '2026-12-20' })
    })

    it('explica quando o documento mudou enquanto a tela estava aberta', async () => {
        legalApi.getLegalAcceptances.mockResolvedValue({ required: { terms: '2026-12-15' }, pending: ['terms'] })
        legalApi.acceptLegalDocuments.mockRejectedValue({ response: { status: 409, data: { error: 'x' } } })
        renderGate()

        fireEvent.click(await screen.findByRole('checkbox'))
        fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))

        expect((await screen.findByRole('alert')).textContent).toContain('Recarregue a página')
        expect(screen.queryByText('Painel')).toBeNull()
    })

    it('não trava o dono fora do painel se a consulta falhar', async () => {
        legalApi.getLegalAcceptances.mockRejectedValue(new Error('offline'))
        renderGate()
        await waitFor(() => expect(screen.getByText('Painel')).toBeTruthy())
    })
})
