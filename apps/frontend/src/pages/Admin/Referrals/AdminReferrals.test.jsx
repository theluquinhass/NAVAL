// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const notify = vi.fn()
vi.mock('../../../components/ui/feedbackContext.js', () => ({ useToast: () => notify }))
vi.mock('../../../services/adminApi.js', () => ({
    listReferrals: vi.fn(),
    createReferral: vi.fn(),
    getReferral: vi.fn(),
    setReferralActive: vi.fn()
}))

const adminApi = await import('../../../services/adminApi.js')
const { default: AdminReferrals } = await import('./index.jsx')
const { default: AdminReferralDetail } = await import('./Detail.jsx')

const JOAO = {
    id: 'link-1', code: 'joao-7k2m', name: 'João', active: true, created_at: '2026-12-28T13:00:00.000Z',
    signups: 5, trial: 1, paying: 2, canceled: 1, other: 1, paid_total: '245.50'
}
const ANA = { ...JOAO, id: 'link-2', code: 'ana-9x9x', name: 'Ana', signups: 1, trial: 0, paying: 1, canceled: 0, other: 0, paid_total: '35.00' }

const writeText = vi.fn()
beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
})
afterEach(() => { vi.resetAllMocks() })

function renderList() {
    render(<MemoryRouter initialEntries={['/admin/referrals']}><AdminReferrals /></MemoryRouter>)
}

describe('Aba Indicações (admin)', () => {
    it('soma todos os links e mostra os números de cada um', async () => {
        adminApi.listReferrals.mockResolvedValue([JOAO, ANA])
        renderList()

        const row = (await screen.findByRole('link', { name: 'João' })).closest('tr')
        expect(within(row).getAllByRole('cell').slice(1, 7).map((cell) => cell.textContent)).toEqual(['5', '1', '2', '1', '1', 'R$ 245,50'])
        expect(screen.getByText('Cadastros por indicação').nextSibling.textContent).toBe('6')
        expect(screen.getByText('Pagando agora').nextSibling.textContent).toBe('3')
        expect(screen.getAllByText('Total recebido')[0].nextSibling.textContent).toBe('R$ 280,50')
        expect(screen.getByRole('link', { name: 'Indicações' }).getAttribute('aria-current')).toBe('page')
        expect(screen.getByRole('link', { name: 'Clientes' }).getAttribute('href')).toBe('/admin/barbershops')
    })

    it('cria um link, copia e desativa', async () => {
        adminApi.listReferrals.mockResolvedValue([])
        adminApi.createReferral.mockResolvedValue({ id: 'link-1', code: 'joao-7k2m', name: 'João', active: true })
        adminApi.setReferralActive.mockResolvedValue({ id: 'link-1', code: 'joao-7k2m', name: 'João', active: false })
        writeText.mockResolvedValue()
        renderList()

        fireEvent.change(await screen.findByLabelText('Quem vai indicar'), { target: { value: ' João ' } })
        fireEvent.click(screen.getByRole('button', { name: 'Criar link' }))
        fireEvent.click(await screen.findByRole('button', { name: 'Copiar link de João' }))
        expect(adminApi.createReferral).toHaveBeenCalledWith('João')
        await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/?ref=joao-7k2m`))

        fireEvent.click(screen.getByRole('button', { name: 'Desativar link de João' }))
        expect(await screen.findByText('Desativado')).toBeTruthy()
        expect(adminApi.setReferralActive).toHaveBeenCalledWith('link-1', false)
        expect(screen.getByRole('button', { name: 'Ativar link de João' })).toBeTruthy()
    })

    it('avisa quando não consegue carregar', async () => {
        adminApi.listReferrals.mockRejectedValueOnce({ response: { status: 418 } })
        renderList()
        expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível carregar as indicações.')
    })

    it('mantém o nome digitado quando a criação falha', async () => {
        adminApi.listReferrals.mockResolvedValue([])
        adminApi.createReferral.mockRejectedValue({ response: { status: 418 } })
        renderList()
        fireEvent.change(await screen.findByLabelText('Quem vai indicar'), { target: { value: 'João' } })
        fireEvent.click(screen.getByRole('button', { name: 'Criar link' }))
        expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível criar o link.')
        expect(screen.getByLabelText('Quem vai indicar').value).toBe('João')
    })
})

describe('Detalhe da indicação (admin)', () => {
    function renderDetail() {
        render(
            <MemoryRouter initialEntries={['/admin/referrals/link-1']}>
                <Routes><Route path="/admin/referrals/:id" element={<AdminReferralDetail />} /></Routes>
            </MemoryRouter>
        )
    }

    it('lista quem veio, com pagamentos, e não identifica conta excluída', async () => {
        adminApi.getReferral.mockResolvedValue({
            link: JOAO,
            signups: [
                { id: 's1', barbershop_id: 'shop-1', name: 'Barbearia A', signed_up_at: '2026-12-01T13:00:00.000Z', status: 'active', plan: 'yearly', stage: 'paying', paid_total: '315.00', last_payment_at: '2026-12-20T13:00:00.000Z' },
                { id: 's2', barbershop_id: 'shop-2', name: 'Barbearia B', signed_up_at: '2026-12-02T13:00:00.000Z', status: 'trial', plan: 'monthly', stage: 'trial', paid_total: '0', last_payment_at: null },
                { id: 's3', barbershop_id: null, name: null, signed_up_at: '2026-11-01T03:00:00.000Z', status: null, plan: null, stage: 'canceled', paid_total: '35.00', last_payment_at: null }
            ]
        })
        renderDetail()

        const cells = (row) => within(row).getAllByRole('cell').map((cell) => cell.textContent)
        const rows = (await screen.findAllByRole('row')).slice(1)
        expect(cells(rows[0])).toEqual(['Barbearia A', '01/12/2026', 'Ativa', 'Anual', '20/12/2026', 'R$ 315,00'])
        expect(cells(rows[1])).toEqual(['Barbearia B', '02/12/2026', 'Em teste', '—', '—', 'R$ 0,00'])
        expect(cells(rows[2])).toEqual(['Conta excluída', '—', '—', '—', '—', 'R$ 35,00'])
    })

    it('mostra o erro quando o link não existe', async () => {
        adminApi.getReferral.mockRejectedValue({ response: { status: 418 } })
        renderDetail()
        expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível carregar o link de indicação.')
    })
})
