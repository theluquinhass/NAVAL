// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../services/legalApi.js', () => ({ getLegalVersions: vi.fn() }))
vi.mock('../../legal/archive.js', async (importOriginal) => {
    const actual = await importOriginal()
    const archive = actual.indexArchive({
        './versoes/terms-2026-12-15.md': '# Termos de Uso do NAVAL\n\nTexto da primeira versão, com CPF 123.',
        './versoes/terms-2027-03-01.md': '# Termos de Uso do NAVAL\n\nTexto da segunda versão.'
    })
    return {
        ...actual,
        archivedVersions: (pageId) => actual.archivedVersions(pageId, archive),
        archivedSource: (pageId, version) => actual.archivedSource(pageId, version, archive)
    }
})

const legalApi = await import('../../services/legalApi.js')
const { default: LegalPage } = await import('./index.jsx')
const { LEGAL_PAGES } = await import('../../legal/documents.js')

function renderPage(documentId) {
    return render(<MemoryRouter><LegalPage documentId={documentId} /></MemoryRouter>)
}

afterEach(() => vi.clearAllMocks())

function renderAt(url) {
    return render(
        <MemoryRouter initialEntries={[url]}>
            <Routes>
                <Route path="/termos" element={<LegalPage documentId="terms" />} />
                <Route path="/termos/versoes/:version" element={<LegalPage documentId="terms" />} />
            </Routes>
        </MemoryRouter>
    )
}

describe('LegalPage', () => {
    it('mostra os Termos como minuta enquanto não há versão publicada', async () => {
        legalApi.getLegalVersions.mockResolvedValue({})
        renderPage('terms')

        expect(screen.getByRole('heading', { level: 1, name: 'Termos de Uso do NAVAL' })).toBeTruthy()
        expect((await screen.findByRole('note')).textContent).toContain('Minuta em revisão')
        expect(screen.getAllByText(/123\.801\.404-64/).length).toBeGreaterThan(0)
        expect(screen.queryByText(/\[PREENCHER: CPF/)).toBeNull()
        expect(screen.getByText(/R\$ 35,00 por mês/)).toBeTruthy()
        expect(screen.getByText(/R\$ 315,00 por ano \(R\$ 26,25 por mês\)/)).toBeTruthy()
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

    it('os documentos publicados não têm nada a preencher e trazem os prazos combinados', () => {
        for (const page of LEGAL_PAGES) {
            expect(page.source, page.id).not.toContain('[PREENCHER')
        }
        const terms = LEGAL_PAGES.find((page) => page.id === 'terms').source
        expect(terms).toContain('7 dias')
        expect(terms).toContain('**30 dias**')
    })

    it('mostra a versão arquivada congelada, com aviso e link para a atual', async () => {
        renderAt('/termos/versoes/2026-12-15')

        expect((await screen.findByRole('note')).textContent).toContain('Versão de 15/12/2026, arquivada')
        expect(screen.getByText('Texto da primeira versão, com CPF 123.')).toBeTruthy()
        expect(screen.getByRole('link', { name: 'Ver a versão atual' }).getAttribute('href')).toBe('/termos')
        expect(legalApi.getLegalVersions).not.toHaveBeenCalled()
    })

    it('lista as versões publicadas e marca a que está aberta', async () => {
        legalApi.getLegalVersions.mockResolvedValue({ terms: '2027-03-01' })
        renderAt('/termos')

        const history = await screen.findByRole('region', { name: 'Versões publicadas' })
        expect(history.textContent).toContain('01/03/2027 (você está vendo esta)')
        expect(screen.getByRole('link', { name: '15/12/2026' }).getAttribute('href')).toBe('/termos/versoes/2026-12-15')
    })

    it('data inexistente mostra que a versão não foi encontrada', () => {
        renderAt('/termos/versoes/2020-01-01')
        expect(screen.getByRole('heading', { name: 'Versão não encontrada' })).toBeTruthy()
        expect(screen.queryByText(/Texto da/)).toBeNull()
    })
})
