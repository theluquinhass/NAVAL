// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProfileContext } from '../../../contexts/profileContext.js'

vi.mock('../../../services/billingApi.js', () => ({
    getBilling: vi.fn(),
    startCheckout: vi.fn(),
    cancelSubscription: vi.fn()
}))

const billingApi = await import('../../../services/billingApi.js')
const { default: BillingPanel } = await import('./BillingPanel.jsx')

const ACTIVE = { status: 'active', hasAccess: true, billingType: 'CREDIT_CARD', currentPeriodEnd: '2026-12-29', graceEndsOn: '2027-01-05', price: '35.00', invoiceUrl: null }

function renderPanel(activeTab = 'billing') {
    const setBilling = vi.fn()
    render(
        <ProfileContext.Provider value={{ profile: {}, billing: null, setBilling }}>
            <BillingPanel activeTab={activeTab} />
        </ProfileContext.Provider>
    )
    return { setBilling }
}

afterEach(() => vi.clearAllMocks())

describe('Configurações – Assinatura', () => {
    it('só carrega a assinatura quando a aba é aberta', () => {
        renderPanel('business')
        expect(billingApi.getBilling).not.toHaveBeenCalled()
    })

    it('mostra plano, status, próxima cobrança e forma de pagamento', async () => {
        billingApi.getBilling.mockResolvedValue(ACTIVE)
        renderPanel()

        expect(await screen.findByText('Ativa')).toBeTruthy()
        expect(screen.getByText('Plano NAVAL · R$ 35,00/mês')).toBeTruthy()
        expect(screen.getByText('Próxima cobrança em 29/12/2026.')).toBeTruthy()
        expect(screen.getByText('Cartão de crédito')).toBeTruthy()
    })

    it('cancela o plano depois de confirmar e avisa até quando o acesso continua', async () => {
        billingApi.getBilling.mockResolvedValue(ACTIVE)
        billingApi.cancelSubscription.mockResolvedValue({ ...ACTIVE, status: 'canceled', graceEndsOn: null })
        const { setBilling } = renderPanel()

        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar plano' }))
        const dialog = screen.getByRole('dialog', { name: 'Cancelar plano?' })
        expect(dialog.textContent).toContain('continuam funcionando até 29/12/2026')
        expect(billingApi.cancelSubscription).not.toHaveBeenCalled()

        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar plano' }))

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
        expect(billingApi.cancelSubscription).toHaveBeenCalledTimes(1)
        expect(setBilling).toHaveBeenCalledWith({ status: 'canceled', hasAccess: true })
        expect(screen.getByRole('status').textContent).toContain('Plano cancelado')
        expect(screen.getByText('Você não será mais cobrado. O acesso termina em 29/12/2026.')).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Cancelar plano' })).toBeNull()
        expect(screen.getByRole('heading', { name: 'Reativar assinatura' })).toBeTruthy()
    })

    it('desistir de cancelar não chama a API', async () => {
        billingApi.getBilling.mockResolvedValue(ACTIVE)
        renderPanel()

        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar plano' }))
        fireEvent.click(screen.getByRole('button', { name: 'Manter plano' }))

        expect(screen.queryByRole('dialog')).toBeNull()
        expect(billingApi.cancelSubscription).not.toHaveBeenCalled()
    })

    it('mostra o erro quando o cancelamento falha', async () => {
        billingApi.getBilling.mockResolvedValue(ACTIVE)
        billingApi.cancelSubscription.mockRejectedValue({ response: { status: 502, data: { error: 'O serviço de pagamento não respondeu.' } } })
        renderPanel()

        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar plano' }))
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar plano' }))

        expect((await screen.findByRole('alert')).textContent).toContain('O serviço de pagamento não respondeu.')
    })

    it('em atraso mostra o link da fatura e o prazo', async () => {
        billingApi.getBilling.mockResolvedValue({ ...ACTIVE, status: 'past_due', invoiceUrl: 'https://asaas.test/i/late' })
        renderPanel()

        expect((await screen.findByRole('link', { name: 'Pagar mensalidade em aberto' })).getAttribute('href')).toBe('https://asaas.test/i/late')
        expect(screen.getByText('Pague até 05/01/2027 para o painel não ser bloqueado.')).toBeTruthy()
    })

    it('conta isenta não tem cobrança nem cancelamento', async () => {
        billingApi.getBilling.mockResolvedValue({ status: 'exempt', hasAccess: true, billingType: null, price: '35.00', invoiceUrl: null })
        renderPanel()

        expect(await screen.findByText('Sua conta não paga mensalidade.')).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Cancelar plano' })).toBeNull()
    })
})
