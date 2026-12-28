// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/adminApi.js', () => ({
    listBarbershops: vi.fn(),
    getBarbershop: vi.fn(),
    updateBillingStatus: vi.fn(),
    grantFreeDays: vi.fn(),
    removeBookingImage: vi.fn()
}))

const adminApi = await import('../../../services/adminApi.js')
const { default: AdminBarbershops } = await import('./index.jsx')
const { default: AdminBarbershopDetail } = await import('./Detail.jsx')
const { addDaysTo, formatDateOnly } = await import('../../../utils/billing.js')
const { fortalezaToday } = await import('../../../utils/dashboard.js')

const SHOP_A = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Barbearia A',
    slug: 'barbearia-a',
    created_at: '2026-11-25T13:00:00.000Z',
    sells_products: false,
    billing_subscriptions: { status: 'active', billing_type: 'PIX', current_period_end: '2026-12-25' }
}
const SHOP_B = {
    ...SHOP_A,
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Barbearia B',
    slug: 'barbearia-b',
    billing_subscriptions: [{ status: 'past_due' }]
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('Lista de barbearias (admin)', () => {
    it('mostra o status quando a assinatura vem como objeto (PK) ou como lista', async () => {
        adminApi.listBarbershops.mockResolvedValue([SHOP_A, SHOP_B])
        render(<MemoryRouter><AdminBarbershops /></MemoryRouter>)

        const rowA = (await screen.findByText('Barbearia A')).closest('tr')
        expect(within(rowA).getByText('Ativa')).toBeTruthy()
        const rowB = screen.getByText('Barbearia B').closest('tr')
        expect(within(rowB).getByText('Inadimplente')).toBeTruthy()
    })
})

function GoTo({ to }) {
    const navigate = useNavigate()
    return <button type="button" onClick={() => navigate(to)}>Ir para B</button>
}

function renderDetail(initialId = SHOP_A.id) {
    render(
        <MemoryRouter initialEntries={[`/admin/barbershops/${initialId}`]}>
            <Routes>
                <Route
                    path="/admin/barbershops/:id"
                    element={<><GoTo to={`/admin/barbershops/${SHOP_B.id}`} /><AdminBarbershopDetail /></>}
                />
            </Routes>
        </MemoryRouter>
    )
}

describe('Detalhe da barbearia (admin)', () => {
    it('mostra por qual indicação a barbearia veio', async () => {
        adminApi.getBarbershop.mockResolvedValue({ barbershop: { ...SHOP_A, referral_signups: { referral_links: { id: 'link-1', name: 'João' } } }, events: [] })
        renderDetail()
        expect((await screen.findByRole('link', { name: 'João' })).getAttribute('href')).toBe('/admin/referrals/link-1')
    })

    it('pede confirmação antes de cancelar a assinatura', async () => {
        adminApi.getBarbershop.mockResolvedValue({ barbershop: SHOP_A, events: [] })
        adminApi.updateBillingStatus.mockResolvedValue({
            barbershop: { ...SHOP_A, billing_subscriptions: { status: 'canceled' } },
            events: []
        })
        renderDetail()

        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar assinatura' }))
        expect(adminApi.updateBillingStatus).not.toHaveBeenCalled()
        const dialog = screen.getByRole('dialog', { name: 'Cancelar assinatura?' })

        fireEvent.click(within(dialog).getByRole('button', { name: 'Voltar' }))
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(adminApi.updateBillingStatus).not.toHaveBeenCalled()

        fireEvent.click(screen.getByRole('button', { name: 'Marcar inadimplente' }))
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Marcar inadimplente' }))
        await waitFor(() => expect(adminApi.updateBillingStatus).toHaveBeenCalledWith(SHOP_A.id, 'past_due'))
    })

    it('marcar ativa com cobrança em aberto no Asaas avisa que ela será cancelada e informa quantas foram', async () => {
        const late = { ...SHOP_A, billing_subscriptions: { status: 'past_due', billing_type: 'PIX', current_period_end: '2026-12-04', asaas_subscription_id: 'sub_1' } }
        adminApi.getBarbershop.mockResolvedValue({ barbershop: late, events: [] })
        adminApi.updateBillingStatus.mockResolvedValue({ barbershop: { ...late, billing_subscriptions: { ...late.billing_subscriptions, status: 'active' } }, events: [], canceledCharges: 1 })
        renderDetail()

        fireEvent.click(await screen.findByRole('button', { name: 'Marcar ativa' }))
        const dialog = screen.getByRole('dialog', { name: 'Marcar ativa?' })
        expect(dialog.textContent).toContain('as cobranças já vencidas no Asaas serão canceladas')
        expect(adminApi.updateBillingStatus).not.toHaveBeenCalled()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Marcar ativa' }))
        await waitFor(() => expect(adminApi.updateBillingStatus).toHaveBeenCalledWith(SHOP_A.id, 'active'))
        expect(await screen.findByText('Status alterado para "Ativa". 1 cobrança vencida foi cancelada no Asaas.')).toBeTruthy()
    })

    it('marcar isenta com assinatura no Asaas avisa que a cobrança será cancelada', async () => {
        const paying = { ...SHOP_A, billing_subscriptions: { status: 'active', billing_type: 'CREDIT_CARD', current_period_end: '2099-01-10', asaas_subscription_id: 'sub_1' } }
        adminApi.getBarbershop.mockResolvedValue({ barbershop: paying, events: [] })
        adminApi.updateBillingStatus.mockResolvedValue({ barbershop: { ...paying, billing_subscriptions: { ...paying.billing_subscriptions, status: 'exempt' } }, events: [] })
        renderDetail()

        fireEvent.click(await screen.findByRole('button', { name: 'Marcar isenta' }))
        const dialog = screen.getByRole('dialog', { name: 'Marcar isenta?' })
        expect(dialog.textContent).toContain('cancela a assinatura no Asaas')
        expect(adminApi.updateBillingStatus).not.toHaveBeenCalled()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Marcar isenta' }))
        await waitFor(() => expect(adminApi.updateBillingStatus).toHaveBeenCalledWith(SHOP_A.id, 'exempt'))
    })

    it('se a releitura falhar depois de salvar, mostra sucesso e pede para atualizar (nunca erro)', async () => {
        adminApi.getBarbershop.mockResolvedValue({ barbershop: { ...SHOP_A, billing_subscriptions: { status: 'trial', current_period_end: '2099-01-10' } }, events: [] })
        adminApi.grantFreeDays.mockResolvedValue({ barbershop: null, events: null, reloadRequired: true })
        renderDetail()

        fireEvent.click(await screen.findByRole('button', { name: 'Dar dias grátis' }))
        fireEvent.click(within(screen.getByRole('dialog', { name: 'Dar dias grátis' })).getByRole('button', { name: 'Dar 30 dias grátis' }))

        expect(await screen.findByText('Dias grátis aplicados. Atualize a página para ver os dados novos.')).toBeTruthy()
        expect(screen.queryByRole('alert')).toBeNull()
        expect(screen.getByText('Barbearia A')).toBeTruthy()
    })

    it('ações não destrutivas não pedem confirmação', async () => {
        adminApi.getBarbershop.mockResolvedValue({ barbershop: SHOP_A, events: [] })
        adminApi.updateBillingStatus.mockResolvedValue({
            barbershop: { ...SHOP_A, billing_subscriptions: { status: 'exempt' } },
            events: []
        })
        renderDetail()

        fireEvent.click(await screen.findByRole('button', { name: 'Marcar isenta' }))
        expect(screen.queryByRole('dialog')).toBeNull()
        await waitFor(() => expect(adminApi.updateBillingStatus).toHaveBeenCalledWith(SHOP_A.id, 'exempt'))
    })

    it('ao trocar de barbearia volta a carregar e não mostra os dados nem o erro anteriores', async () => {
        adminApi.getBarbershop.mockImplementation((id) => (id === SHOP_A.id
            ? Promise.reject({ response: { status: 404, data: { error: 'Barbearia não encontrada.' } } })
            : new Promise(() => {})))
        renderDetail()

        expect((await screen.findByRole('alert')).textContent).toBe('Barbearia não encontrada.')
        fireEvent.click(screen.getByRole('button', { name: 'Ir para B' }))

        expect(await screen.findByRole('status')).toBeTruthy()
        expect(screen.queryByRole('alert')).toBeNull()
        expect(adminApi.getBarbershop).toHaveBeenLastCalledWith(SHOP_B.id)
    })

    it('remove uma foto imprópria só depois de confirmar', async () => {
        const photo = (kind) => ({ kind, updated_at: '2026-12-17T12:00:00.000Z' })
        adminApi.getBarbershop.mockResolvedValue({ barbershop: { ...SHOP_A, booking_page_images: [photo('cover'), photo('logo')] }, events: [] })
        adminApi.removeBookingImage.mockResolvedValue({ barbershop: { ...SHOP_A, booking_page_images: [photo('logo')] }, events: [] })
        renderDetail()

        fireEvent.click(await screen.findByRole('button', { name: 'Remover foto de capa' }))
        expect(adminApi.removeBookingImage).not.toHaveBeenCalled()
        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover foto' }))

        expect(await screen.findByText('Foto removida.')).toBeTruthy()
        expect(adminApi.removeBookingImage).toHaveBeenCalledWith(SHOP_A.id, 'cover')
        expect(screen.queryByRole('button', { name: 'Remover foto de capa' })).toBeNull()
        expect(screen.getByRole('button', { name: 'Remover logo' })).toBeTruthy()
    })

    it('assinante ativo: dias grátis adiam a próxima cobrança (ex.: prêmio por indicação)', async () => {
        const paying = { ...SHOP_A, billing_subscriptions: { status: 'active', current_period_end: '2099-01-10', asaas_subscription_id: 'sub_1' } }
        adminApi.getBarbershop.mockResolvedValue({ barbershop: paying, events: [] })
        adminApi.grantFreeDays.mockResolvedValue({
            barbershop: { ...paying, billing_subscriptions: { ...paying.billing_subscriptions, current_period_end: '2099-02-09' } },
            events: [{ id: 'admin_1', event: 'ADMIN_FREE_DAYS_30', created_at: '2026-12-08T12:00:00Z' }]
        })
        renderDetail()

        fireEvent.click(await screen.findByRole('button', { name: 'Dar dias grátis' }))
        const dialog = screen.getByRole('dialog', { name: 'Dar dias grátis' })
        expect(within(dialog).getByText('A próxima cobrança no Asaas passa para 09/02/2099. O dono não paga nada até lá.')).toBeTruthy()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Dar 30 dias grátis' }))

        await waitFor(() => expect(adminApi.grantFreeDays).toHaveBeenCalledWith(SHOP_A.id, 30))
        expect(await screen.findByText('Dias grátis aplicados. Próxima cobrança em 09/02/2099.')).toBeTruthy()
        expect(screen.getByText('ADMIN_FREE_DAYS_30')).toBeTruthy()
    })

    it('sem acesso vira teste a partir de hoje e avisa que a cobrança aberta será cancelada', async () => {
        const pendingShop = { ...SHOP_A, billing_subscriptions: { status: 'pending', current_period_end: null, asaas_subscription_id: 'sub_1' } }
        adminApi.getBarbershop.mockResolvedValue({ barbershop: pendingShop, events: [] })
        renderDetail()

        fireEvent.click(await screen.findByRole('button', { name: 'Dar dias grátis' }))
        const dialog = screen.getByRole('dialog', { name: 'Dar dias grátis' })
        fireEvent.click(within(dialog).getByRole('radio', { name: '15 dias' }))
        const lastDay = formatDateOnly(addDaysTo(fortalezaToday(), 14))
        expect(within(dialog).getByText(`Teste grátis até ${lastDay}. A cobrança aberta no Asaas será cancelada.`)).toBeTruthy()
    })

    it('aceita outro número de dias e recusa fora de 1 a 365', async () => {
        adminApi.getBarbershop.mockResolvedValue({ barbershop: { ...SHOP_A, billing_subscriptions: { status: 'trial', current_period_end: '2099-01-10' } }, events: [] })
        adminApi.grantFreeDays.mockResolvedValue({ barbershop: SHOP_A, events: [] })
        renderDetail()

        fireEvent.click(await screen.findByRole('button', { name: 'Dar dias grátis' }))
        const dialog = screen.getByRole('dialog', { name: 'Dar dias grátis' })
        fireEvent.click(within(dialog).getByRole('radio', { name: 'Outro' }))
        const input = within(dialog).getByLabelText('Quantidade de dias')

        fireEvent.change(input, { target: { value: '400' } })
        expect(within(dialog).getByRole('button', { name: 'Dar dias grátis' }).disabled).toBe(true)
        expect(within(dialog).getByText('Use de 1 a 365 dias.')).toBeTruthy()

        fireEvent.change(input, { target: { value: '45' } })
        expect(within(dialog).getByText('Teste grátis até 24/02/2099.')).toBeTruthy()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Dar 45 dias grátis' }))
        await waitFor(() => expect(adminApi.grantFreeDays).toHaveBeenCalledWith(SHOP_A.id, 45))
    })

    it('não oferece dias grátis para isenta nem inadimplente, e explica por quê', async () => {
        adminApi.getBarbershop.mockResolvedValue({ barbershop: { ...SHOP_A, billing_subscriptions: { status: 'past_due', current_period_end: '2026-10-01' } }, events: [] })
        renderDetail()

        expect(await screen.findByText(/Pagamento em atraso: regularize antes de dar dias grátis/)).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Dar dias grátis' })).toBeNull()
    })

    it('não há mais a ação de teste grátis no admin', async () => {
        adminApi.getBarbershop.mockResolvedValue({ barbershop: { ...SHOP_A, billing_subscriptions: { status: 'pending' } }, events: [] })
        renderDetail()

        expect(await screen.findByRole('button', { name: 'Dar dias grátis' })).toBeTruthy()
        expect(screen.queryByRole('button', { name: /teste grátis/i })).toBeNull()
    })
})
