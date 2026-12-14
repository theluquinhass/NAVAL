// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProfileContext } from '../../contexts/profileContext.js'
import { AuthContext } from '../../contexts/authContext.js'

vi.mock('../../services/billingApi.js', () => ({
    getBilling: vi.fn(),
    startCheckout: vi.fn(),
    cancelSubscription: vi.fn()
}))

vi.mock('../../services/accountApi.js', () => ({
    exportAccount: vi.fn(),
    deleteAccount: vi.fn()
}))

const billingApi = await import('../../services/billingApi.js')
const { default: Subscribe, POLL_INTERVAL_MS } = await import('./index.jsx')
const { default: SubscriptionRoute } = await import('../../routes/SubscriptionRoute.jsx')

function renderSubscribe({ billing = { status: 'pending', hasAccess: false }, refreshProfile = vi.fn(), signOut = vi.fn() } = {}) {
    render(
        <AuthContext.Provider value={{ signOut }}>
            <ProfileContext.Provider value={{ profile: { name: 'Barbearia do Zé' }, billing, refreshProfile }}>
                <MemoryRouter initialEntries={['/assinatura']}>
                    <Routes>
                        <Route path="/assinatura" element={<Subscribe />} />
                        <Route path="/dashboard" element={<p>Painel liberado</p>} />
                    </Routes>
                </MemoryRouter>
            </ProfileContext.Provider>
        </AuthContext.Provider>
    )
    return { refreshProfile, signOut }
}

afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
})

describe('Página de assinatura', () => {
    it('resume as regras do contrato antes do botão de pagar', async () => {
        billingApi.getBilling.mockResolvedValue({ status: 'pending', hasAccess: false })
        renderSubscribe()
        await waitFor(() => expect(billingApi.getBilling).toHaveBeenCalled())
        const summary = screen.getByRole('region', { name: 'Antes de assinar' })

        expect(summary.textContent).toContain('Renova sozinho a cada 6 meses')
        expect(summary.textContent).toContain('7 dias')
        expect(summary.textContent).toContain('O semestre já pago não é devolvido')
        expect(screen.getByRole('link', { name: 'Termos de Uso' }).getAttribute('href')).toBe('/termos')
        expect(screen.getByRole('link', { name: 'Política de Privacidade' }).getAttribute('href')).toBe('/privacidade')
    })

    it('mostra os três planos com o semestral sugerido e muda o resumo e o botão conforme o plano', async () => {
        billingApi.getBilling.mockResolvedValue({ status: 'pending', hasAccess: false })
        billingApi.startCheckout.mockResolvedValue({ checkoutUrl: null })
        renderSubscribe()
        await waitFor(() => expect(billingApi.getBilling).toHaveBeenCalled())

        expect(screen.getByRole('radio', { name: /Semestral/ }).checked).toBe(true)
        expect(screen.getByRole('radio', { name: /Mensal/ }).closest('label').textContent).toContain('R$ 35,00/mês')
        const yearly = screen.getByRole('radio', { name: /Anual/ })
        expect(yearly.closest('label').textContent).toContain('R$ 26,25/mês')
        expect(yearly.closest('label').textContent).toContain('economize R$ 105,00')

        fireEvent.click(yearly)
        const summary = screen.getByRole('region', { name: 'Antes de assinar' })
        expect(summary.textContent).toContain('R$ 315,00/ano')
        expect(summary.textContent).toContain('Renova sozinho todo ano')
        expect(summary.textContent).toContain('O ano já pago não é devolvido')

        fireEvent.change(screen.getByLabelText('CPF ou CNPJ do responsável'), { target: { value: '52998224725' } })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Assinar por R$ 315,00' })) })
        expect(billingApi.startCheckout).toHaveBeenCalledWith({ cpfCnpj: '52998224725', billingType: 'CREDIT_CARD', plan: 'yearly' })
    })

    it('primeiro pagamento: pede CPF/CNPJ e valida antes de chamar a API', async () => {
        billingApi.getBilling.mockResolvedValue({ status: 'pending', hasAccess: false, invoiceUrl: null })
        renderSubscribe()

        expect(screen.getByRole('heading', { name: 'Assine o NAVAL para começar' })).toBeTruthy()
        fireEvent.change(screen.getByLabelText('CPF ou CNPJ do responsável'), { target: { value: '529982' } })
        expect(screen.getByLabelText('CPF ou CNPJ do responsável').value).toBe('529.982')
        fireEvent.click(screen.getByRole('button', { name: 'Assinar por R$ 175,00' }))

        expect((await screen.findByRole('alert')).textContent).toContain('CPF (11 dígitos) ou CNPJ (14 dígitos)')
        const documentInput = screen.getByLabelText('CPF ou CNPJ do responsável')
        expect(documentInput.getAttribute('aria-invalid')).toBe('true')
        expect(document.activeElement).toBe(documentInput)
        expect(billingApi.startCheckout).not.toHaveBeenCalled()
    })

    it('gera a cobrança, mostra o link e libera o painel quando o pagamento confirma', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        billingApi.getBilling.mockResolvedValue({ status: 'pending', hasAccess: false, invoiceUrl: null })
        billingApi.startCheckout.mockResolvedValue({ checkoutUrl: 'https://asaas.test/i/pay_1' })
        const { refreshProfile } = renderSubscribe()

        fireEvent.change(screen.getByLabelText('CPF ou CNPJ do responsável'), { target: { value: '529.982.247-25' } })
        fireEvent.click(screen.getByLabelText(/^Pix/))
        fireEvent.click(screen.getByRole('button', { name: 'Assinar por R$ 175,00' }))

        const link = await screen.findByRole('link', { name: 'Abrir pagamento' })
        expect(link.getAttribute('href')).toBe('https://asaas.test/i/pay_1')
        expect(link.getAttribute('rel')).toContain('noopener')
        expect(billingApi.startCheckout).toHaveBeenCalledWith({ cpfCnpj: '52998224725', billingType: 'PIX', plan: 'semiannual' })
        // The submit button is gone; focus lands on the next step instead of the page body.
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Falta só pagar' })))

        billingApi.getBilling.mockResolvedValue({ status: 'active', hasAccess: true })
        await act(async () => { await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS) })

        await waitFor(() => expect(refreshProfile).toHaveBeenCalled())
    })

    it('mostra a cobrança que já está em aberto em vez de criar outra', async () => {
        billingApi.getBilling.mockResolvedValue({ status: 'past_due', hasAccess: false, invoiceUrl: 'https://asaas.test/i/old' })
        renderSubscribe({ billing: { status: 'past_due', hasAccess: false } })

        expect(screen.getByRole('heading', { name: 'Seu painel está bloqueado' })).toBeTruthy()
        expect((await screen.findByRole('link', { name: 'Abrir pagamento' })).getAttribute('href')).toBe('https://asaas.test/i/old')

        fireEvent.click(screen.getByRole('button', { name: 'Trocar forma de pagamento' }))
        expect(screen.getByLabelText('CPF ou CNPJ do responsável')).toBeTruthy()
    })

    it('ignora link de pagamento que não seja HTTPS', async () => {
        billingApi.getBilling.mockResolvedValue({ status: 'past_due', hasAccess: false, invoiceUrl: 'http://asaas.test/i/old' })
        renderSubscribe({ billing: { status: 'past_due', hasAccess: false } })

        await waitFor(() => expect(billingApi.getBilling).toHaveBeenCalled())
        expect(await screen.findByLabelText('CPF ou CNPJ do responsável')).toBeTruthy()
        expect(screen.queryByRole('link', { name: 'Abrir pagamento' })).toBeNull()
    })

    it('não sobrepõe consultas de status quando a API demora', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        billingApi.getBilling.mockResolvedValueOnce({ status: 'past_due', hasAccess: false, invoiceUrl: 'https://asaas.test/i/old' })
        renderSubscribe({ billing: { status: 'past_due', hasAccess: false } })
        await screen.findByRole('link', { name: 'Abrir pagamento' })

        let finishSlowCheck
        billingApi.getBilling.mockReturnValueOnce(new Promise((resolve) => { finishSlowCheck = resolve }))
        await act(async () => { await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS) })
        expect(billingApi.getBilling).toHaveBeenCalledTimes(2)

        // The slow check is still pending: several intervals pass without new requests.
        await act(async () => { await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3) })
        expect(billingApi.getBilling).toHaveBeenCalledTimes(2)

        billingApi.getBilling.mockResolvedValue({ status: 'past_due', hasAccess: false })
        await act(async () => { finishSlowCheck({ status: 'past_due', hasAccess: false }) })
        await act(async () => { await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS) })
        expect(billingApi.getBilling).toHaveBeenCalledTimes(3)
    })

    it('sem link de cobrança ainda: avisa que está gerando, esconde o formulário e não quebra se recarregar falhar', async () => {
        billingApi.getBilling.mockResolvedValue({ status: 'pending', hasAccess: false, invoiceUrl: null })
        billingApi.startCheckout.mockResolvedValue({ checkoutUrl: null })
        const refreshProfile = vi.fn().mockRejectedValue(new Error('offline'))
        renderSubscribe({ refreshProfile })

        fireEvent.change(screen.getByLabelText('CPF ou CNPJ do responsável'), { target: { value: '529.982.247-25' } })
        fireEvent.click(screen.getByRole('button', { name: 'Assinar por R$ 175,00' }))

        // A rejected refreshProfile without .catch would surface as an unhandled
        // rejection, which fails the Vitest run.
        await waitFor(() => expect(refreshProfile).toHaveBeenCalled())
        await act(async () => { await Promise.resolve() })
        expect(screen.getByRole('heading', { name: 'Gerando sua cobrança' })).toBeTruthy()
        // No second click possible: it would create another subscription.
        expect(screen.queryByLabelText('CPF ou CNPJ do responsável')).toBeNull()
    })

    it('quem tem acesso vai direto para o painel', async () => {
        billingApi.getBilling.mockResolvedValue({ status: 'active', hasAccess: true })
        renderSubscribe({ billing: { status: 'active', hasAccess: true } })
        expect(await screen.findByText('Painel liberado')).toBeTruthy()
    })
})

describe('SubscriptionRoute', () => {
    function renderRoute(billing) {
        render(
            <ProfileContext.Provider value={{ profile: {}, billing }}>
                <MemoryRouter initialEntries={['/dashboard']}>
                    <Routes>
                        <Route path="/dashboard" element={<SubscriptionRoute><p>Painel</p></SubscriptionRoute>} />
                        <Route path="/assinatura" element={<p>Tela de assinatura</p>} />
                    </Routes>
                </MemoryRouter>
            </ProfileContext.Provider>
        )
    }

    it('manda o dono bloqueado para a assinatura', () => {
        renderRoute({ status: 'pending', hasAccess: false })
        expect(screen.getByText('Tela de assinatura')).toBeTruthy()
    })

    it('deixa entrar quem tem acesso ou quando o status é desconhecido', () => {
        renderRoute({ status: 'past_due', hasAccess: true })
        expect(screen.getByText('Painel')).toBeTruthy()
    })

    it('teste grátis encerrado tem título e texto próprios', async () => {
        billingApi.getBilling.mockResolvedValue({ status: 'trial', hasAccess: false, currentPeriodEnd: '2026-11-01', invoiceUrl: null })
        renderSubscribe({ billing: { status: 'trial', hasAccess: false } })

        expect(await screen.findByRole('heading', { level: 1, name: 'Seu teste grátis terminou' })).toBeTruthy()
        expect(screen.getByText(/Assine para continuar usando a agenda online/)).toBeTruthy()
        expect(screen.queryByText(/Assine de novo/)).toBeNull()
    })
})
