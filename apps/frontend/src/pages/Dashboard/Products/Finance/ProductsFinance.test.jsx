import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../../services/productsApi.js', () => ({
    getProductFinanceOverview: vi.fn(),
    listProducts: vi.fn(),
    createSale: vi.fn(),
    refundSale: vi.fn()
}))
vi.mock('../../../../services/financeApi.js', () => ({ createRefund: vi.fn() }))

const productsApi = await import('../../../../services/productsApi.js')
const { default: FeedbackProvider } = await import('../../../../components/ui/FeedbackProvider.jsx')
const { default: ProductsFinance } = await import('./index.jsx')

const summary = (salesCount, purchasesCount) => ({
    grossRevenue: 30, refunds: 0, netRevenue: 30, purchaseExpenses: 10, balance: 20,
    salesCount, paymentsCount: salesCount, refundsCount: 0, purchasesCount
})
const sale = (n) => ({ id: `s${n}`, sold_at: `2026-12-0${n}T13:00:00.000Z`, payment_method: `Pix ${n}`, status: 'completed', total_amount: `${n}0.00` })
const payment = (n) => ({ id: `p${n}`, sale_id: `s${n}`, amount: `${n}0.00`, paid_at: `2026-12-0${n}T13:00:00.000Z` })
const purchase = (n) => ({ id: `e${n}`, description: `Compra ${n}`, amount: '10.00', spent_at: `2026-12-0${n}T13:00:00.000Z` })
const FIRST = { summary: summary(2, 2), sales: [sale(2)], payments: [payment(2)], refunds: [], purchases: [purchase(2)] }
const SECOND = {
    summary: summary(2, 2),
    sales: [sale(1)],
    payments: [payment(1)],
    refunds: [{ id: 'r1', payment_id: 'p1', amount: '4.00' }],
    purchases: [purchase(1)]
}

const button = (name) => screen.queryByRole('button', { name })

async function renderPage(first = FIRST) {
    productsApi.getProductFinanceOverview.mockResolvedValueOnce(first)
    render(<FeedbackProvider><ProductsFinance /></FeedbackProvider>)
    await screen.findByRole('heading', { name: 'Vendas de produtos' })
}

describe('Vendas e compras: listas longas', () => {
    beforeEach(() => {
        vi.resetAllMocks()
        productsApi.listProducts.mockResolvedValue([])
    })
    afterEach(cleanup)

    it('com tudo na tela, não mostra "Carregar mais"', async () => {
        await renderPage({ ...FIRST, summary: summary(1, 1) })
        expect(screen.queryByText(/Mostrando/)).toBeNull()
    })

    it('carrega as vendas seguintes com o pagamento e os estornos delas', async () => {
        await renderPage()
        fireEvent.click(button('Registrar estorno financeiro'))
        expect(screen.getByText(/Só aparecem as vendas já carregadas/)).toBeTruthy()

        productsApi.getProductFinanceOverview.mockResolvedValueOnce({ ...SECOND, sales: [sale(2), sale(1)], payments: [payment(2), payment(1)] })
        fireEvent.click(button('Carregar mais vendas'))

        // The repeated row is not duplicated.
        expect(await screen.findByText('Pix 1 · 1 estorno(s)')).toBeTruthy()
        expect(screen.getAllByRole('button', { name: 'Estorno financeiro' })).toHaveLength(2)
        const [first, second] = productsApi.getProductFinanceOverview.mock.calls
        expect(second).toEqual([first[0], first[1], { offset: 1 }])
        expect(button('Carregar mais vendas')).toBeNull()
        expect(button('Carregar mais compras')).toBeTruthy()
        expect(screen.getByRole('option', { name: /restante R\$\s6,00/ })).toBeTruthy()
        expect(screen.queryByText(/Só aparecem as vendas já carregadas/)).toBeNull()
    })

    it('carrega as compras seguintes sem mexer nas vendas', async () => {
        await renderPage()
        productsApi.getProductFinanceOverview.mockResolvedValueOnce(SECOND)
        fireEvent.click(button('Carregar mais compras'))

        expect(await screen.findByText('Compra 1')).toBeTruthy()
        expect(button('Carregar mais compras')).toBeNull()
        expect(button('Carregar mais vendas')).toBeTruthy()
        expect(screen.queryByText(/Pix 1/)).toBeNull()
    })

    it('se carregar mais falhar, avisa e mantém a lista e o botão', async () => {
        await renderPage()
        productsApi.getProductFinanceOverview.mockRejectedValueOnce({ response: { status: 418 } })
        fireEvent.click(button('Carregar mais vendas'))

        expect(await screen.findByText('Não foi possível carregar mais itens.')).toBeTruthy()
        expect(screen.getByText('Pix 2')).toBeTruthy()
        expect(button('Carregar mais vendas').disabled).toBe(false)
    })

    it('descarta a página que chega depois de trocar o período', async () => {
        await renderPage()
        let finishPage
        productsApi.getProductFinanceOverview
            .mockReturnValueOnce(new Promise((resolve) => { finishPage = resolve }))
            .mockResolvedValueOnce({ ...FIRST, sales: [sale(3)], payments: [payment(3)] })
        fireEvent.click(button('Carregar mais vendas'))
        fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-01-01' } })
        await screen.findByText('Pix 3')

        finishPage(SECOND)
        await waitFor(() => expect(button('Carregar mais vendas').disabled).toBe(false))
        expect(screen.queryByText(/Pix 1/)).toBeNull()
    })
})
