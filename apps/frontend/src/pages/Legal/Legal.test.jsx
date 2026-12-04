// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../services/legalApi.js', () => ({ getLegalVersions: vi.fn() }))

const legalApi = await import('../../services/legalApi.js')
const { default: LegalPage } = await import('./index.jsx')
const { LEGAL_PAGES } = await import('../../legal/documents.js')

function renderPage(documentId) {
    return render(<MemoryRouter><LegalPage documentId={documentId} /></MemoryRouter>)
}

afterEach(() => vi.clearAllMocks())

describe('LegalPage', () => {
    it('mostra os Termos como minuta enquanto não há versão publicada', async () => {
        legalApi.getLegalVersions.mockResolvedValue({})
        renderPage('terms')

        expect(screen.getByRole('heading', { level: 1, name: 'Termos de Uso do NAVAL' })).toBeTruthy()
        expect((await screen.findByRole('note')).textContent).toContain('Minuta em revisão')
        expect(screen.getAllByText(/\[PREENCHER: CPF do responsável/).length).toBeGreaterThan(0)
        expect(screen.getByText(/R\$ 35,00\/mês/)).toBeTruthy()
    })

    it('mostra a versão em vigor quando o documento é publicado', async () => {
        legalApi.getLegalVersions.mockResolvedValue({ privacy: '2026-12-15' })
        renderPage('privacy')

        expect(await screen.findByText('Versão em vigor: 2026-12-15')).toBeTruthy()
        expect(screen.queryByText(/Minuta em revisão/)).toBeNull()
    })

    it('cada documento tem título, rota e ligação com o aceite', () => {
        for (const page of LEGAL_PAGES) {
            expect(page.source).toMatch(/^# /)
            expect(page.path).toMatch(/^\/(termos|privacidade)/)
            expect(['terms', 'privacy']).toContain(page.acceptance)
        }
    })

    it('os documentos não prometem prazos sem marcar o que falta decidir', () => {
        const terms = LEGAL_PAGES.find((page) => page.id === 'terms').source
        expect(terms).toContain('7 dias')
        expect(terms).toContain('[PREENCHER: antecedência do aviso')
    })
})
