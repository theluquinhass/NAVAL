// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProfileContext } from '../../../contexts/profileContext.js'

vi.mock('../../../services/billingApi.js', () => ({
    getBilling: vi.fn(),
    startCheckout: vi.fn(),
    cancelSubscription: vi.fn(),
    changePlan: vi.fn(),
    getRefundEligibility: vi.fn().mockResolvedValue({ eligible: false }),
    requestRefund: vi.fn()
}))

const billingApi = await import('../../../services/billingApi.js')
const { default: BillingPanel } = await import('./BillingPanel.jsx')

const ACTIVE = { status: 'active', hasAccess: true, billingType: 'CREDIT_CARD', currentPeriodEnd: '2026-12-29', graceEndsOn: '2027-01-05', price: '35.00', invoiceUrl: null, hasAsaasSubscription: true }
const CANCELED = { ...ACTIVE, status: 'canceled', graceEndsOn: null, cardPending: false }

async function submitReactivation() {
    fireEvent.change(await screen.findByLabelText('CPF ou CNPJ do responsável'), { target: { value: '52998224725' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reativar por R$ 175,00' }))
}

function renderPanel(activeTab = 'billing') {
    const setBilling = vi.fn()
    render(
        <ProfileContext.Provider value={{ profile: {}, billing: null, setBilling }}>
            <BillingPanel activeTab={activeTab} />
        </ProfileContext.Provider>
    )
    return { setBilling }
}

// The panel compares the billing dates in these tests with today.
beforeEach(() => {
    vi.setSystemTime('2026-12-05T15:00:00.000Z')
})

afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
    billingApi.getRefundEligibility.mockResolvedValue({ eligible: false })
})

describe('Configurações – Pix', () => {
    it('Pix ativo mostra o botão da próxima cobrança com o vencimento', async () => {
        billingApi.getBilling.mockResolvedValue({ ...ACTIVE, billingType: 'PIX', plan: 'semiannual', invoiceUrl: 'https://asaas.test/i/next', invoiceDueDate: '2027-01-02' })
        renderPanel()
        const link = await screen.findByRole('link', { name: 'Pagar com Pix (vence em 02/01/2027)' })
        expect(link.getAttribute('href')).toBe('https://asaas.test/i/next')
        expect(link.getAttribute('target')).toBe('_blank')
    })
})

describe('Configurações – em atraso', () => {
    it('ainda na tolerância, pode gerar a cobrança em outra forma de pagamento', async () => {
        billingApi.getBilling.mockResolvedValue({ ...ACTIVE, status: 'past_due', plan: 'monthly', graceEndsOn: '2026-12-12', invoiceUrl: 'https://asaas.test/i/late' })
        billingApi.startCheckout.mockResolvedValue({ checkoutUrl: 'https://asaas.test/i/new' })
        renderPanel()

        fireEvent.click(await screen.findByRole('button', { name: 'Pagar de outra forma (Pix ou outro cartão)' }))
        expect(screen.getByText(/continua com acesso até 12\/12\/2026/)).toBeTruthy()
        expect(screen.getByRole('radio', { name: /Mensal/ }).checked).toBe(true)
        fireEvent.click(screen.getByRole('radio', { name: /Pix/ }))
        fireEvent.change(screen.getByLabelText('CPF ou CNPJ do responsável'), { target: { value: '52998224725' } })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Gerar cobrança por R$ 35,00' })) })

        expect(billingApi.startCheckout).toHaveBeenCalledWith({ cpfCnpj: '52998224725', billingType: 'PIX', plan: 'monthly' })
        expect((await screen.findByRole('link', { name: 'Pagar cobrança em aberto' })).getAttribute('href')).toBe('https://asaas.test/i/new')
    })

    it('bloqueado (sem tolerância) não mostra a troca aqui', async () => {
        billingApi.getBilling.mockResolvedValue({ ...ACTIVE, status: 'past_due', hasAccess: false })
        renderPanel()
        expect(await screen.findByRole('button', { name: 'Cancelar plano' })).toBeTruthy()
        expect(screen.queryByRole('button', { name: /Pagar de outra forma/ })).toBeNull()
    })
})

describe('Configurações – troca de plano', () => {
    it('troca para o plano anual valendo da próxima cobrança e mostra o novo plano', async () => {
        billingApi.getBilling.mockResolvedValue({ ...ACTIVE, plan: 'monthly' })
        billingApi.changePlan.mockResolvedValue({ ...ACTIVE, plan: 'yearly', price: '315.00' })
        const { setBilling } = renderPanel()

        fireEvent.click(await screen.findByRole('button', { name: 'Trocar plano' }))
        const dialog = screen.getByRole('dialog', { name: 'Trocar de plano' })
        expect(within(dialog).queryByRole('radio', { name: /Mensal/ })).toBeNull()
        expect(dialog.textContent).toContain('Nada é cobrado nem devolvido agora')
        fireEvent.click(within(dialog).getByRole('radio', { name: /Anual/ }))
        expect(dialog.textContent).toContain('29/12/2026')
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Trocar para o anual' })) })

        expect(billingApi.changePlan).toHaveBeenCalledWith('yearly')
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(screen.getByText('Plano Anual · R$ 315,00/ano')).toBeTruthy()
        expect(screen.getByRole('status').textContent).toContain('A próxima cobrança, em 29/12/2026, será de R$ 315,00')
        expect(setBilling).toHaveBeenCalled()
    })

    it('se a troca falhar, mantém a janela aberta com o erro', async () => {
        billingApi.getBilling.mockResolvedValue({ ...ACTIVE, plan: 'semiannual' })
        billingApi.changePlan.mockRejectedValue({ response: { status: 502, data: { code: 'PLAN_CHANGE_FAILED', error: 'O serviço de pagamento não confirmou a troca. Seu plano continua o mesmo; tente de novo em instantes.' } } })
        renderPanel()

        fireEvent.click(await screen.findByRole('button', { name: 'Trocar plano' }))
        const dialog = screen.getByRole('dialog', { name: 'Trocar de plano' })
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Trocar para o mensal' })) })

        expect(within(dialog).getByRole('alert').textContent).toContain('Seu plano continua o mesmo')
        expect(screen.getByText('Plano Semestral · R$ 175,00/semestre')).toBeTruthy()
    })

    it('assinatura ativa sem cobrança no Asaas (liberada pelo admin) não oferece a troca', async () => {
        billingApi.getBilling.mockResolvedValue({ ...ACTIVE, hasAsaasSubscription: false })
        renderPanel()
        expect(await screen.findByRole('button', { name: 'Cancelar plano' })).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Trocar plano' })).toBeNull()
    })

    it('teste grátis e conta isenta mostram "Plano NAVAL", não um plano que não escolheram', async () => {
        billingApi.getBilling.mockResolvedValue({ status: 'trial', hasAccess: true, currentPeriodEnd: '2099-01-10', plan: 'monthly', hasAsaasSubscription: false })
        renderPanel()
        expect(await screen.findByText('Plano NAVAL')).toBeTruthy()
        expect(screen.queryByText(/Plano Mensal/)).toBeNull()
    })

    it('só oferece a troca com a assinatura ativa', async () => {
        billingApi.getBilling.mockResolvedValue({ ...ACTIVE, status: 'past_due', hasAccess: true })
        renderPanel()
        expect(await screen.findByRole('button', { name: 'Cancelar plano' })).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Trocar plano' })).toBeNull()
    })
})

describe('Configurações – Assinatura', () => {
    it('só carrega a assinatura quando a aba é aberta', () => {
        renderPanel('business')
        expect(billingApi.getBilling).not.toHaveBeenCalled()
    })

    it('mostra plano, status, próxima cobrança e forma de pagamento', async () => {
        billingApi.getBilling.mockResolvedValue(ACTIVE)
        renderPanel()

        expect(await screen.findByText('Ativa')).toBeTruthy()
        expect(screen.getByText('Plano Mensal · R$ 35,00/mês')).toBeTruthy()
        expect(screen.getByText('Próxima cobrança em 29/12/2026.')).toBeTruthy()
        expect(screen.getByText('Cartão de crédito')).toBeTruthy()
    })

    it('cancela o plano depois de confirmar e avisa até quando o acesso continua', async () => {
        billingApi.getBilling.mockResolvedValue(ACTIVE)
        billingApi.cancelSubscription.mockResolvedValue({ ...ACTIVE, status: 'canceled', graceEndsOn: null })
        const { setBilling } = renderPanel()

        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar plano' }))
        const dialog = screen.getByRole('dialog', { name: 'Cancelar plano?' })
        // Canceled: access ends the day before current_period_end.
        expect(dialog.textContent).toContain('continuam funcionando até 28/12/2026')
        expect(billingApi.cancelSubscription).not.toHaveBeenCalled()

        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar plano' }))

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
        expect(billingApi.cancelSubscription).toHaveBeenCalledTimes(1)
        expect(setBilling).toHaveBeenCalledWith({ status: 'canceled', hasAccess: true, currentPeriodEnd: '2026-12-29' })
        expect(screen.getByRole('status').textContent).toContain('Plano cancelado')
        expect(screen.getByText('Você não será mais cobrado. Seu último dia de acesso é 28/12/2026.')).toBeTruthy()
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
        billingApi.cancelSubscription.mockRejectedValue({ response: { status: 502, data: { code: 'ASAAS_UNAVAILABLE', error: 'O serviço de pagamento não respondeu.' } } })
        renderPanel()

        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar plano' }))
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar plano' }))

        expect((await screen.findByRole('alert')).textContent).toContain('O serviço de pagamento não respondeu.')
    })

    it('em atraso mostra o link da fatura e o prazo', async () => {
        billingApi.getBilling.mockResolvedValue({ ...ACTIVE, status: 'past_due', invoiceUrl: 'https://asaas.test/i/late' })
        renderPanel()

        expect((await screen.findByRole('link', { name: 'Pagar cobrança em aberto' })).getAttribute('href')).toBe('https://asaas.test/i/late')
        expect(screen.getByText('Pague até 05/01/2027 para o painel não ser bloqueado.')).toBeTruthy()
    })

    it('não mostra link de fatura que não seja HTTPS', async () => {
        billingApi.getBilling.mockResolvedValue({ ...ACTIVE, status: 'past_due', invoiceUrl: 'javascript:alert(1)' })
        renderPanel()

        expect(await screen.findByText('Pague até 05/01/2027 para o painel não ser bloqueado.')).toBeTruthy()
        expect(screen.queryByRole('link', { name: 'Pagar cobrança em aberto' })).toBeNull()
    })

    it('reativar com cartão no período pago abre o cadastro do cartão sem cobrar agora', async () => {
        billingApi.getBilling.mockResolvedValue(CANCELED)
        billingApi.startCheckout.mockResolvedValue({ checkoutUrl: 'https://asaas.test/checkout/chk_1', firstChargeOn: '2026-12-29' })
        renderPanel()

        await submitReactivation()

        const link = await screen.findByRole('link', { name: 'Cadastrar cartão' })
        expect(link.getAttribute('href')).toBe('https://asaas.test/checkout/chk_1')
        expect(screen.getByText('Cadastre o cartão na página do Asaas. Nada é cobrado agora: a primeira cobrança de R$ 175,00 será em 29/12/2026.')).toBeTruthy()
        expect(screen.queryByRole('link', { name: 'Pagar cobrança em aberto' })).toBeNull()
        expect(screen.queryByRole('heading', { name: 'Reativar assinatura' })).toBeNull()
        // Focus moves in a passive effect after the render; wait for it instead of racing it.
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Último passo: cadastrar o cartão' })))
    })

    it('permite trocar a forma de pagamento durante o cadastro do cartão', async () => {
        billingApi.getBilling.mockResolvedValue(CANCELED)
        billingApi.startCheckout.mockResolvedValue({ checkoutUrl: 'https://asaas.test/checkout/chk_1', firstChargeOn: '2026-12-29' })
        renderPanel()
        await submitReactivation()

        fireEvent.click(await screen.findByRole('button', { name: 'Trocar forma de pagamento' }))

        expect(screen.queryByRole('link', { name: 'Cadastrar cartão' })).toBeNull()
        expect(screen.getByRole('heading', { name: 'Reativar assinatura' })).toBeTruthy()
        expect(document.activeElement).toBe(screen.getByLabelText('CPF ou CNPJ do responsável'))
    })

    it('leva o foco ao formulário mesmo com o clique no instante em que o botão aparece', async () => {
        billingApi.getBilling.mockResolvedValue(CANCELED)
        billingApi.startCheckout.mockResolvedValue({ checkoutUrl: 'https://asaas.test/checkout/chk_1', firstChargeOn: '2026-12-29' })
        renderPanel()
        let clicked = false
        const observer = new MutationObserver(() => {
            const button = screen.queryByRole('button', { name: 'Trocar forma de pagamento' })
            if (!button || clicked) return
            clicked = true
            button.click()
        })
        observer.observe(document.body, { childList: true, subtree: true })
        try {
            await submitReactivation()
            await waitFor(() => expect(clicked).toBe(true))
            await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('CPF ou CNPJ do responsável')))
        } finally {
            observer.disconnect()
        }
    })

    it('libera a assinatura assim que o Asaas confirma o cartão', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        billingApi.getBilling.mockResolvedValue(CANCELED)
        billingApi.startCheckout.mockResolvedValue({ checkoutUrl: 'https://asaas.test/checkout/chk_1', firstChargeOn: '2026-12-29' })
        const { setBilling } = renderPanel()
        await submitReactivation()
        await screen.findByRole('link', { name: 'Cadastrar cartão' })

        billingApi.getBilling.mockResolvedValue(ACTIVE)
        await act(async () => { await vi.advanceTimersByTimeAsync(5_000) })

        expect((await screen.findByRole('status')).textContent).toContain('Assinatura reativada')
        expect(setBilling).toHaveBeenCalledWith({ status: 'active', hasAccess: true, currentPeriodEnd: '2026-12-29' })
        expect(screen.getByText('Ativa')).toBeTruthy()
        expect(screen.queryByRole('link', { name: 'Cadastrar cartão' })).toBeNull()
    })

    it('ao voltar para a tela com o cartão em confirmação mostra o aviso e permite tentar de novo', async () => {
        billingApi.getBilling.mockResolvedValue({ ...CANCELED, cardPending: true })
        renderPanel()

        expect(await screen.findByText('Cartão em confirmação')).toBeTruthy()
        expect(screen.getByRole('heading', { name: 'Reativar assinatura' })).toBeTruthy()
        expect(screen.getByText(/Gere um novo link abaixo; o anterior deixa de valer/)).toBeTruthy()
    })

    it('durante o teste grátis permite assinar já sabendo que a cobrança é no fim do teste', async () => {
        billingApi.getBilling.mockResolvedValue({ ...CANCELED, status: 'trial', billingType: null, currentPeriodEnd: '2027-01-01' })
        billingApi.startCheckout.mockResolvedValue({ checkoutUrl: null })
        renderPanel()

        expect(await screen.findByRole('heading', { name: 'Assinar o NAVAL' })).toBeTruthy()
        expect(screen.getByText('Assine agora e continue sem interrupção: nada é cobrado antes de 01/01/2027, quando o teste acaba.')).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Cancelar plano' })).toBeNull()

        fireEvent.change(screen.getByLabelText('CPF ou CNPJ do responsável'), { target: { value: '52998224725' } })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Assinar por R$ 175,00' })) })

        expect(billingApi.startCheckout).toHaveBeenCalled()
        expect(await screen.findByText('Assinatura confirmada. Nada é cobrado agora: a primeira cobrança, de R$ 175,00, será em 01/01/2027, o último dia do teste.')).toBeTruthy()
    })

    it('reativar no Pix com o período ainda correndo diz que nada foi cobrado (não só "reativada")', async () => {
        billingApi.getBilling.mockResolvedValue({ ...CANCELED, currentPeriodEnd: '2027-01-02' })
        billingApi.startCheckout.mockResolvedValue({ checkoutUrl: null })
        renderPanel()

        fireEvent.change(await screen.findByLabelText('CPF ou CNPJ do responsável'), { target: { value: '52998224725' } })
        fireEvent.click(screen.getByRole('radio', { name: /Pix/ }))
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reativar por R$ 175,00' })) })

        const status = await screen.findByText(/Assinatura confirmada\. Nada é cobrado agora/)
        expect(status.textContent).toBe('Assinatura confirmada. Nada é cobrado agora: seu acesso continua e a primeira cobrança, de R$ 175,00 no Pix, será em 02/01/2027.')
        expect(screen.queryByText('Assinatura reativada.')).toBeNull()
    })

    it('conta isenta não tem cobrança nem cancelamento', async () => {
        billingApi.getBilling.mockResolvedValue({ status: 'exempt', hasAccess: true, billingType: null, price: '35.00', invoiceUrl: null })
        renderPanel()

        expect(await screen.findByText('Sua conta não paga assinatura.')).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Cancelar plano' })).toBeNull()
    })

    it('nos 7 dias, oferece desistir, devolve o primeiro pagamento e encerra o acesso', async () => {
        billingApi.getBilling.mockResolvedValue(ACTIVE)
        billingApi.getRefundEligibility.mockResolvedValue({ eligible: true, until: '2026-12-10', value: '35.00' })
        billingApi.requestRefund.mockResolvedValue({ billing: { ...CANCELED, hasAccess: false, currentPeriodEnd: '2026-12-04' }, refundStatus: 'done' })
        const { setBilling } = renderPanel()

        expect(await screen.findByText(/Até/)).toBeTruthy()
        expect(screen.getByText(/10\/12\/2026/)).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Desistir e receber o reembolso' }))

        const dialog = screen.getByRole('dialog', { name: 'Desistir e receber o reembolso?' })
        expect(dialog.textContent).toMatch(/R\$\s35,00/)
        expect(dialog.textContent).toContain('termina hoje')
        fireEvent.click(within(dialog).getByRole('button', { name: 'Desistir e receber o reembolso' }))

        await waitFor(() => expect(billingApi.requestRefund).toHaveBeenCalledTimes(1))
        await waitFor(() => expect(setBilling).toHaveBeenCalledWith({ status: 'canceled', hasAccess: false, currentPeriodEnd: '2026-12-04' }))
        expect(screen.queryByRole('button', { name: 'Desistir e receber o reembolso' })).toBeNull()
    })

    it('estorno em análise no Asaas: não diz que devolveu e avisa que está em análise', async () => {
        billingApi.getBilling.mockResolvedValue(ACTIVE)
        billingApi.getRefundEligibility.mockResolvedValue({ eligible: true, until: '2026-12-10', value: '35.00' })
        billingApi.requestRefund.mockResolvedValue({ billing: { ...CANCELED, hasAccess: true }, refundStatus: 'pending' })
        const { setBilling } = renderPanel()

        fireEvent.click(await screen.findByRole('button', { name: 'Desistir e receber o reembolso' }))
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desistir e receber o reembolso' }))

        const message = await screen.findByText(/em análise/)
        expect(message.textContent).toMatch(/R\$\s35,00/)
        expect(message.textContent).not.toContain('devolvemos')
        await waitFor(() => expect(setBilling).toHaveBeenCalledWith({ status: 'canceled', hasAccess: true, currentPeriodEnd: '2026-12-29' }))
        expect(screen.queryByRole('button', { name: 'Desistir e receber o reembolso' })).toBeNull()
    })

    it('com o estorno já pedido e em análise, mostra o aviso no lugar do botão', async () => {
        billingApi.getBilling.mockResolvedValue(CANCELED)
        billingApi.getRefundEligibility.mockResolvedValue({ eligible: false, pending: true, value: '35.00' })
        renderPanel()

        expect(await screen.findByText(/devolução de R\$\s35,00 está em análise/)).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Desistir e receber o reembolso' })).toBeNull()
    })

    it('fora do prazo não mostra o reembolso', async () => {
        billingApi.getBilling.mockResolvedValue(ACTIVE)
        renderPanel()

        expect(await screen.findByText('Ativa')).toBeTruthy()
        await waitFor(() => expect(billingApi.getRefundEligibility).toHaveBeenCalled())
        expect(screen.queryByRole('button', { name: 'Desistir e receber o reembolso' })).toBeNull()
    })

    it('se o Asaas falhar no estorno, explica que o plano já foi cancelado e a devolução está garantida', async () => {
        billingApi.getBilling.mockResolvedValue(ACTIVE)
        billingApi.getRefundEligibility.mockResolvedValue({ eligible: true, until: '2026-12-10', value: '35.00' })
        billingApi.requestRefund.mockRejectedValue({ response: { status: 502, data: { code: 'REFUND_FAILED', error: 'O plano foi cancelado, mas o Asaas não conseguiu devolver o valor agora. Tente de novo em alguns minutos ou fale com o suporte: a devolução está garantida.' } } })
        renderPanel()

        fireEvent.click(await screen.findByRole('button', { name: 'Desistir e receber o reembolso' }))
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desistir e receber o reembolso' }))

        expect((await screen.findByRole('alert')).textContent).toContain('devolução está garantida')
    })

    it('se o Asaas estiver fora do ar antes de qualquer mudança, não diz que o plano foi cancelado', async () => {
        billingApi.getBilling.mockResolvedValue(ACTIVE)
        billingApi.getRefundEligibility.mockResolvedValue({ eligible: true, until: '2026-12-10', value: '35.00' })
        billingApi.requestRefund.mockRejectedValue({ response: { status: 502, data: { code: 'ASAAS_UNAVAILABLE', error: 'O serviço de pagamento não respondeu. Tente novamente em instantes.' } } })
        renderPanel()

        fireEvent.click(await screen.findByRole('button', { name: 'Desistir e receber o reembolso' }))
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desistir e receber o reembolso' }))

        const alert = await screen.findByRole('alert')
        expect(alert.textContent).toContain('não respondeu')
        expect(alert.textContent).not.toMatch(/cancelado|garantida/)
    })

    it('ativa sem cobrança agendada (liberada pelo admin) mostra o aviso e o formulário para assinar', async () => {
        billingApi.getBilling.mockResolvedValue({ ...ACTIVE, hasAsaasSubscription: false, needsSubscription: true })
        renderPanel()

        expect(await screen.findByText(/sem cobrança agendada/)).toBeTruthy()
        expect(screen.getByRole('heading', { name: 'Assinar para continuar' })).toBeTruthy()
    })
})
