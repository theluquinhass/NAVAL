// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/financeApi.js', () => ({
    getFinanceOverview: vi.fn(),
    listPayments: vi.fn(),
    listExpenses: vi.fn(),
    createPayment: vi.fn(),
    createRefund: vi.fn(),
    createExpense: vi.fn(),
    updateExpense: vi.fn(),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn()
}))
vi.mock('../../../services/schedulingApi.js', () => ({
    getAppointments: vi.fn()
}))

const financeApi = await import('../../../services/financeApi.js')
const schedulingApi = await import('../../../services/schedulingApi.js')
const { default: Finance } = await import('./index.jsx')

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PAYMENT = {
    id: '33333333-3333-4333-8333-333333333333',
    paid_at: '2026-11-25T13:00:00.000Z',
    amount: '40.00',
    method: 'Pix',
    source_type: 'manual'
}
const OVERVIEW = {
    summary: { revenue: '40.00', netRevenue: '40.00', refunds: '0.00', refundsCount: 0, expenses: '0.00', expensesCount: 0, balance: '40.00', paymentsCount: 1 },
    payments: [PAYMENT],
    expenses: [],
    categories: []
}

async function renderFinance() {
    financeApi.getFinanceOverview.mockResolvedValue(OVERVIEW)
    schedulingApi.getAppointments.mockResolvedValue([])
    render(<Finance />)
    await screen.findByRole('heading', { name: 'Pagamentos' })
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('Financeiro', () => {
    it('mantém o formulário aberto e preenchido quando os dados recarregam', async () => {
        await renderFinance()
        fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }))
        fireEvent.change(screen.getByLabelText('Valor recebido (R$)'), { target: { value: '25.50' } })

        financeApi.createCategory.mockResolvedValue({ id: 'c1', name: 'Aluguel' })
        financeApi.getFinanceOverview.mockReturnValue(new Promise(() => {}))
        fireEvent.change(screen.getByLabelText('Nova categoria'), { target: { value: 'Aluguel' } })
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

        await waitFor(() => expect(financeApi.getFinanceOverview).toHaveBeenCalledTimes(2))
        expect(screen.getByLabelText('Valor recebido (R$)').value).toBe('25.50')
        expect(screen.getByText('Atualizando dados financeiros...')).toBeTruthy()
        expect(screen.queryByText('Carregando dados financeiros...')).toBeNull()
    })

    it('reenvia a mesma chave de idempotência ao tentar de novo o pagamento', async () => {
        await renderFinance()
        fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }))
        fireEvent.change(screen.getByLabelText('Valor recebido (R$)'), { target: { value: '25.50' } })

        financeApi.createPayment.mockRejectedValueOnce({ response: { status: 500, data: {} } })
        fireEvent.click(screen.getAllByRole('button', { name: 'Registrar pagamento' }).at(-1))
        await screen.findByText('Não foi possível concluir a solicitação agora. Tente novamente.')

        financeApi.createPayment.mockResolvedValueOnce({ id: 'p2' })
        fireEvent.click(screen.getAllByRole('button', { name: 'Registrar pagamento' }).at(-1))
        await screen.findByText('Pagamento registrado.')

        const [first, retry] = financeApi.createPayment.mock.calls.map(([payload]) => payload)
        expect(first.idempotencyKey).toMatch(UUID)
        expect(retry.idempotencyKey).toBe(first.idempotencyKey)
    })

    it('carrega mais pagamentos e despesas além da primeira página', async () => {
        const second = { ...PAYMENT, id: '44444444-4444-4444-8444-444444444444', amount: '15.00' }
        const expense = { id: 'e1', description: 'Aluguel', amount: '900.00', spent_at: '2026-11-02T13:00:00.000Z', source_type: 'manual' }
        const older = { ...expense, id: 'e2', description: 'Luz' }
        financeApi.getFinanceOverview.mockResolvedValue({
            ...OVERVIEW, paymentsTotal: 2, expenses: [expense], expensesTotal: 2
        })
        schedulingApi.getAppointments.mockResolvedValue([])
        render(<Finance />)
        await screen.findByRole('heading', { name: 'Pagamentos' })

        expect(screen.getAllByText('Mostrando 1 de 2.')).toHaveLength(2)
        financeApi.listPayments.mockResolvedValue({ rows: [PAYMENT, second], total: 2 })
        fireEvent.click(screen.getByRole('button', { name: 'Carregar mais pagamentos' }))
        expect(await screen.findByText('R$ 15,00')).toBeTruthy()
        const [from, to, options] = financeApi.listPayments.mock.calls[0]
        expect(from).toBe(financeApi.getFinanceOverview.mock.calls[0][0])
        expect(to).toBe(financeApi.getFinanceOverview.mock.calls[0][1])
        expect(options).toEqual({ offset: 1 })
        expect(screen.getAllByRole('button', { name: 'Estornar' })).toHaveLength(2)
        expect(screen.queryByRole('button', { name: 'Carregar mais pagamentos' })).toBeNull()

        financeApi.listExpenses.mockResolvedValue({ rows: [older], total: 2 })
        fireEvent.click(screen.getByRole('button', { name: 'Carregar mais despesas' }))
        expect(await screen.findByText('Luz')).toBeTruthy()
        expect(financeApi.listExpenses.mock.calls[0][2]).toEqual({ offset: 1 })
        expect(screen.queryByText(/Mostrando/)).toBeNull()
    })

    it('enquanto os dados recarregam, "Carregar mais" fica desativado', async () => {
        financeApi.getFinanceOverview.mockResolvedValue({ ...OVERVIEW, paymentsTotal: 5 })
        schedulingApi.getAppointments.mockResolvedValue([])
        render(<Finance />)
        await screen.findByRole('heading', { name: 'Pagamentos' })
        expect(screen.getByRole('button', { name: 'Carregar mais pagamentos' }).disabled).toBe(false)

        let finishReload
        financeApi.getFinanceOverview.mockReturnValueOnce(new Promise((resolve) => { finishReload = resolve }))
        financeApi.createCategory.mockResolvedValue({ id: 'c1', name: 'Aluguel' })
        fireEvent.change(screen.getByLabelText('Nova categoria'), { target: { value: 'Aluguel' } })
        fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))
        await screen.findByText('Atualizando dados financeiros...')

        expect(screen.getByRole('button', { name: 'Carregar mais pagamentos' }).disabled).toBe(true)
        finishReload({ ...OVERVIEW, paymentsTotal: 5 })
        await waitFor(() => expect(screen.getByRole('button', { name: 'Carregar mais pagamentos' }).disabled).toBe(false))
        expect(financeApi.listPayments).not.toHaveBeenCalled()
    })

    it('se carregar mais falhar, avisa e mantém o botão', async () => {
        financeApi.getFinanceOverview.mockResolvedValue({ ...OVERVIEW, paymentsTotal: 5 })
        schedulingApi.getAppointments.mockResolvedValue([])
        render(<Finance />)
        await screen.findByRole('heading', { name: 'Pagamentos' })

        financeApi.listPayments.mockRejectedValue({ response: { status: 500, data: {} } })
        fireEvent.click(screen.getByRole('button', { name: 'Carregar mais pagamentos' }))
        expect(await screen.findByText('Não foi possível concluir a solicitação agora. Tente novamente.')).toBeTruthy()
        expect(screen.getByRole('button', { name: 'Carregar mais pagamentos' })).toBeTruthy()
    })

    it('depois de uma falha, mudar o valor gera uma chave nova; mudar só a observação mantém', async () => {
        await renderFinance()
        fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }))
        fireEvent.change(screen.getByLabelText('Valor recebido (R$)'), { target: { value: '25.50' } })
        const submit = () => fireEvent.click(screen.getAllByRole('button', { name: 'Registrar pagamento' }).at(-1))

        financeApi.createPayment.mockRejectedValue({ response: { status: 500, data: {} } })
        submit()
        await screen.findByText('Não foi possível concluir a solicitação agora. Tente novamente.')
        fireEvent.change(screen.getByLabelText(/^Observação \(opcional\)/), { target: { value: 'troco' } })
        submit()
        await waitFor(() => expect(financeApi.createPayment).toHaveBeenCalledTimes(2))
        await screen.findByText('Não foi possível concluir a solicitação agora. Tente novamente.')
        fireEvent.change(screen.getByLabelText('Valor recebido (R$)'), { target: { value: '30.00' } })
        financeApi.createPayment.mockResolvedValueOnce({ id: 'p3' })
        submit()
        await screen.findByText('Pagamento registrado.')

        const [first, noteOnly, newAmount] = financeApi.createPayment.mock.calls.map(([payload]) => payload)
        expect(noteOnly.idempotencyKey).toBe(first.idempotencyKey)
        expect(newAmount.idempotencyKey).toMatch(UUID)
        expect(newAmount.idempotencyKey).not.toBe(first.idempotencyKey)
    })

    it('se o servidor recusa a observação corrigida com 409, mostra o aviso e não troca a chave', async () => {
        const reused = 'Esse registro já foi salvo com outros dados. Recarregue a página e confira antes de registrar de novo.'
        await renderFinance()
        fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }))
        fireEvent.change(screen.getByLabelText('Valor recebido (R$)'), { target: { value: '25.50' } })
        const submit = () => fireEvent.click(screen.getAllByRole('button', { name: 'Registrar pagamento' }).at(-1))

        financeApi.createPayment.mockRejectedValueOnce({ response: { status: 500, data: {} } })
        submit()
        await screen.findByText('Não foi possível concluir a solicitação agora. Tente novamente.')
        fireEvent.change(screen.getByLabelText(/^Observação \(opcional\)/), { target: { value: 'troco' } })
        financeApi.createPayment.mockRejectedValueOnce({
            response: { status: 409, data: { error: reused, code: 'IDEMPOTENCY_KEY_REUSED' } }
        })
        submit()
        expect(await screen.findByText(reused)).toBeTruthy()

        financeApi.createPayment.mockRejectedValueOnce({ response: { status: 500, data: {} } })
        submit()
        await waitFor(() => expect(financeApi.createPayment).toHaveBeenCalledTimes(3))
        const keys = financeApi.createPayment.mock.calls.map(([payload]) => payload.idempotencyKey)
        expect(new Set(keys).size).toBe(1)
    })

    it('despesa nova envia chave de idempotência e a repete ao tentar de novo', async () => {
        await renderFinance()
        fireEvent.click(screen.getByRole('button', { name: 'Registrar despesa' }))
        fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Café' } })
        fireEvent.change(screen.getByLabelText('Valor (R$)'), { target: { value: '18.90' } })
        const submit = () => fireEvent.click(screen.getAllByRole('button', { name: 'Registrar despesa' }).at(-1))

        financeApi.createExpense.mockRejectedValueOnce({ response: { status: 500, data: {} } })
        submit()
        await screen.findByText('Não foi possível concluir a solicitação agora. Tente novamente.')
        financeApi.createExpense.mockResolvedValueOnce({ id: 'e1' })
        submit()
        await screen.findByText('Despesa registrada.')

        const [first, retry] = financeApi.createExpense.mock.calls.map(([payload]) => payload)
        expect(first.idempotencyKey).toMatch(UUID)
        expect(retry.idempotencyKey).toBe(first.idempotencyKey)
    })

    it('"Registrar estorno" abre o formulário com o primeiro pagamento e envia chave de idempotência', async () => {
        await renderFinance()
        fireEvent.click(screen.getByRole('button', { name: 'Registrar estorno' }))

        expect(screen.getByLabelText('Pagamento').value).toBe(PAYMENT.id)
        fireEvent.change(screen.getByLabelText('Valor estornado (R$)'), { target: { value: '10.00' } })
        financeApi.createRefund.mockResolvedValue({ id: 'r1' })
        fireEvent.click(screen.getAllByRole('button', { name: 'Registrar estorno' }).at(-1))

        await waitFor(() => expect(financeApi.createRefund).toHaveBeenCalledTimes(1))
        const [payload] = financeApi.createRefund.mock.calls[0]
        expect(payload.paymentId).toBe(PAYMENT.id)
        expect(payload.idempotencyKey).toMatch(UUID)
    })

    it('lista só agendamentos sem pagamento e tira da lista o que acabou de ser pago', async () => {
        const lucas = { id: 'a1', starts_at: '2026-12-03T10:00:00.000Z', customer_name: 'Lucas Caetano', status: 'confirmed' }
        const ana = { id: 'a2', starts_at: '2026-12-03T11:00:00.000Z', customer_name: 'Ana', status: 'confirmed' }
        financeApi.getFinanceOverview.mockResolvedValue(OVERVIEW)
        schedulingApi.getAppointments.mockResolvedValueOnce([lucas, ana]).mockResolvedValue([ana])
        render(<Finance />)
        await screen.findByRole('heading', { name: 'Pagamentos' })

        expect(schedulingApi.getAppointments.mock.calls[0][2]).toEqual({ unpaid: true })
        fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }))
        const select = screen.getByLabelText('Agendamento (opcional)')
        await waitFor(() => expect(within(select).getAllByRole('option')).toHaveLength(3))
        expect(screen.getByText(/A lista mostra só agendamentos ainda sem pagamento/)).toBeTruthy()

        fireEvent.change(screen.getByLabelText('Valor recebido (R$)'), { target: { value: '35' } })
        fireEvent.change(select, { target: { value: 'a1' } })
        financeApi.createPayment.mockResolvedValueOnce({ id: 'p9' })
        fireEvent.click(screen.getAllByRole('button', { name: 'Registrar pagamento' }).at(-1))
        await screen.findByText('Pagamento registrado.')

        await waitFor(() => expect(schedulingApi.getAppointments).toHaveBeenCalledTimes(2))
        fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }))
        const reopened = screen.getByLabelText('Agendamento (opcional)')
        await waitFor(() => expect(within(reopened).getAllByRole('option').map((option) => option.textContent))
            .toEqual(['Sem agendamento vinculado', expect.stringContaining('Ana')]))
    })

    it('aceita valor com vírgula e envia no formato da API', async () => {
        await renderFinance()
        fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }))
        fireEvent.change(screen.getByLabelText('Valor recebido (R$)'), { target: { value: '24,90' } })
        financeApi.createPayment.mockResolvedValueOnce({ id: 'p3' })
        fireEvent.click(screen.getAllByRole('button', { name: 'Registrar pagamento' }).at(-1))

        await screen.findByText('Pagamento registrado.')
        expect(financeApi.createPayment.mock.calls[0][0].amount).toBe('24.90')
    })
})
