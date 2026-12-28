// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../contexts/authContext.js'

vi.mock('../../services/accountApi.js', () => ({
    exportAccount: vi.fn(),
    deleteAccount: vi.fn()
}))
vi.mock('../../utils/dataExport.js', async (importOriginal) => ({
    ...(await importOriginal()),
    downloadFile: vi.fn()
}))

const accountApi = await import('../../services/accountApi.js')
const dataExport = await import('../../utils/dataExport.js')
const { default: DataRights } = await import('./DataRights.jsx')

function renderDataRights(signOut = vi.fn().mockResolvedValue({ error: null })) {
    render(
        <AuthContext.Provider value={{ signOut }}>
            <MemoryRouter initialEntries={['/dashboard/settings?tab=data']}>
                <Routes>
                    <Route path="/dashboard/settings" element={<DataRights />} />
                    <Route path="/" element={<p>Página inicial</p>} />
                </Routes>
            </MemoryRouter>
        </AuthContext.Provider>
    )
    return signOut
}

afterEach(() => vi.clearAllMocks())

describe('DataRights', () => {
    it('baixa todos os dados em JSON e os clientes em planilha', async () => {
        accountApi.exportAccount.mockResolvedValue({ customers: [{ name: 'Ana', phone: '84999991234' }], appointments: [] })
        renderDataRights()

        fireEvent.click(screen.getByRole('button', { name: /Tudo \(JSON\)/ }))
        await waitFor(() => expect(dataExport.downloadFile).toHaveBeenCalledTimes(1))
        const [jsonName, jsonContent, jsonType] = dataExport.downloadFile.mock.calls[0]
        expect(jsonName).toMatch(/^naval-dados-\d{4}-\d{2}-\d{2}\.json$/)
        expect(JSON.parse(jsonContent).customers[0].name).toBe('Ana')
        expect(jsonType).toBe('application/json')

        fireEvent.click(screen.getByRole('button', { name: /Clientes \(planilha\)/ }))
        await waitFor(() => expect(dataExport.downloadFile).toHaveBeenCalledTimes(2))
        expect(dataExport.downloadFile.mock.calls[1][1]).toContain('Ana;84999991234')
    })

    it('baixa os agendamentos com o nome do serviço', async () => {
        accountApi.exportAccount.mockResolvedValue({
            services: [{ id: 'service-1', name: 'Corte' }],
            appointments: [{
                starts_at: '2026-12-28T12:00:00+00:00', ends_at: '2026-12-28T12:30:00+00:00',
                customer_name: 'Ana', customer_phone: '84999991234', status: 'confirmed', service_id: 'service-1'
            }]
        })
        renderDataRights()

        fireEvent.click(screen.getByRole('button', { name: /Agendamentos \(planilha\)/ }))
        await waitFor(() => expect(dataExport.downloadFile).toHaveBeenCalledTimes(1))
        expect(dataExport.downloadFile.mock.calls[0][1])
            .toContain('28/12/2026 09:00;28/12/2026 09:30;Ana;84999991234;Confirmado;Corte')
    })

    it('mostra erro se a exportação falhar', async () => {
        accountApi.exportAccount.mockRejectedValue({ response: { status: 500, data: { error: 'Falhou a exportação.' } } })
        renderDataRights()

        fireEvent.click(screen.getByRole('button', { name: /Tudo \(JSON\)/ }))

        expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível concluir a solicitação')
    })

    it('só exclui a conta com a palavra EXCLUIR e depois sai da conta', async () => {
        accountApi.deleteAccount.mockResolvedValue()
        const signOut = renderDataRights()

        fireEvent.click(screen.getByRole('button', { name: 'Excluir conta e dados' }))
        expect((await screen.findByRole('alert')).textContent).toContain('Digite EXCLUIR')
        expect(accountApi.deleteAccount).not.toHaveBeenCalled()

        fireEvent.change(screen.getByLabelText('Digite EXCLUIR para confirmar'), { target: { value: 'excluir' } })
        fireEvent.click(screen.getByRole('button', { name: 'Excluir conta e dados' }))

        expect(await screen.findByText('Página inicial')).toBeTruthy()
        expect(accountApi.deleteAccount).toHaveBeenCalledWith('excluir')
        expect(signOut).toHaveBeenCalled()
    })

    it('mantém a conta e explica quando a cobrança não pôde ser cancelada', async () => {
        accountApi.deleteAccount.mockRejectedValue({ response: { status: 503, data: { error: 'Não foi possível cancelar a cobrança da assinatura agora.' } } })
        const signOut = renderDataRights()

        fireEvent.change(screen.getByLabelText('Digite EXCLUIR para confirmar'), { target: { value: 'EXCLUIR' } })
        fireEvent.click(screen.getByRole('button', { name: 'Excluir conta e dados' }))

        expect((await screen.findByRole('alert')).textContent).toContain('Nada foi excluído')
        expect(signOut).not.toHaveBeenCalled()
        expect(screen.getByRole('button', { name: 'Excluir conta e dados' }).disabled).toBe(false)
    })
})
