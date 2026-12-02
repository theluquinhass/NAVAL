// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/adminApi.js', () => ({
    listBarbershops: vi.fn(),
    getBarbershop: vi.fn(),
    updateBillingStatus: vi.fn(),
    grantTrial: vi.fn()
}))

const adminApi = await import('../../../services/adminApi.js')
const { default: AdminBarbershops } = await import('./index.jsx')
const { default: AdminBarbershopDetail } = await import('./Detail.jsx')
const { trialEndDate, formatDateOnly } = await import('../../../utils/billing.js')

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

    it('dá teste grátis escolhendo os dias e mostra até quando o acesso fica liberado', async () => {
        const pendingShop = { ...SHOP_A, billing_subscriptions: { status: 'pending', current_period_end: null } }
        adminApi.getBarbershop.mockResolvedValue({ barbershop: pendingShop, events: [] })
        adminApi.grantTrial.mockResolvedValue({
            barbershop: { ...SHOP_A, billing_subscriptions: { status: 'trial', current_period_end: trialEndDate(14) } },
            events: [{ id: 'admin_1', event: 'ADMIN_TRIAL_GRANTED_14_DAYS', created_at: '2026-12-02T12:00:00Z' }]
        })
        renderDetail()

        fireEvent.click(await screen.findByRole('button', { name: 'Dar teste grátis' }))
        const dialog = screen.getByRole('dialog', { name: 'Dar teste grátis' })
        expect(within(dialog).getByText(`Acesso liberado até ${formatDateOnly(trialEndDate(30))}.`)).toBeTruthy()

        fireEvent.click(within(dialog).getByRole('radio', { name: '14 dias' }))
        expect(within(dialog).getByText(`Acesso liberado até ${formatDateOnly(trialEndDate(14))}.`)).toBeTruthy()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Liberar teste grátis' }))

        await waitFor(() => expect(adminApi.grantTrial).toHaveBeenCalledWith(SHOP_A.id, 14))
        expect(await screen.findByText(`Teste grátis liberado até ${formatDateOnly(trialEndDate(14))}.`)).toBeTruthy()
        expect(screen.getByText('Em teste')).toBeTruthy()
        expect(screen.getByText('ADMIN_TRIAL_GRANTED_14_DAYS')).toBeTruthy()
    })

    it('aceita outro número de dias e recusa fora de 1 a 90', async () => {
        adminApi.getBarbershop.mockResolvedValue({ barbershop: { ...SHOP_A, billing_subscriptions: { status: 'exempt' } }, events: [] })
        renderDetail()

        fireEvent.click(await screen.findByRole('button', { name: 'Dar teste grátis' }))
        const dialog = screen.getByRole('dialog', { name: 'Dar teste grátis' })
        expect(within(dialog).getByText(/tira a isenção/)).toBeTruthy()
        fireEvent.click(within(dialog).getByRole('radio', { name: 'Outro' }))
        const input = within(dialog).getByLabelText('Quantidade de dias')

        fireEvent.change(input, { target: { value: '120' } })
        expect(within(dialog).getByRole('button', { name: 'Liberar teste grátis' }).disabled).toBe(true)
        expect(within(dialog).getByText('Use de 1 a 90 dias.')).toBeTruthy()

        fireEvent.change(input, { target: { value: '45' } })
        fireEvent.click(within(dialog).getByRole('button', { name: 'Liberar teste grátis' }))
        await waitFor(() => expect(adminApi.grantTrial).toHaveBeenCalledWith(SHOP_A.id, 45))
    })

    it('não oferece teste grátis para assinatura paga em andamento', async () => {
        adminApi.getBarbershop.mockResolvedValue({ barbershop: SHOP_A, events: [] })
        renderDetail()

        expect(await screen.findByRole('button', { name: 'Marcar isenta' })).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Dar teste grátis' })).toBeNull()
    })
})
