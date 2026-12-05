// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../../services/financeApi.js', () => ({
    createRefund: vi.fn()
}))

const financeApi = await import('../../../../services/financeApi.js')
const { default: SaleRefundForm } = await import('./SaleRefundForm.jsx')

const PAYMENT_A = { id: 'pay-a', amount: '60.00', paid_at: '2026-11-25T13:00:00.000Z' }
const PAYMENT_B = { id: 'pay-b', amount: '30.00', paid_at: '2026-11-26T13:00:00.000Z' }
const REFUNDS = [{ payment_id: 'pay-a', amount: '20.00' }]

function renderForm(props = {}) {
    const onSaved = vi.fn()
    const onCancel = vi.fn()
    render(
        <SaleRefundForm
            payments={[PAYMENT_A, PAYMENT_B]}
            refunds={REFUNDS}
            initialPaymentId=""
            onCancel={onCancel}
            onSaved={onSaved}
            {...props}
        />
    )
    return { onSaved, onCancel }
}

function fillAmount(value) {
    fireEvent.change(screen.getByLabelText('Valor estornado (R$)'), { target: { value } })
}

// fireEvent.submit skips jsdom's native constraint validation so the
// component's own validation (the one users hit on old browsers) runs.
function submit() {
    fireEvent.submit(screen.getByRole('button', { name: 'Registrar estorno' }).closest('form'))
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('SaleRefundForm', () => {
    it('mostra o valor restante de cada venda descontando estornos anteriores', () => {
        renderForm()

        const options = within(screen.getByLabelText('Venda')).getAllByRole('option').map((option) => option.textContent.replace(/\s/g, ' '))
        expect(options[1]).toContain('restante R$ 40,00')
        expect(options[2]).toContain('restante R$ 30,00')
        expect(screen.getByLabelText('Venda').value).toBe('pay-a')
    })

    it('pré-seleciona a venda indicada', () => {
        renderForm({ initialPaymentId: 'pay-b' })
        expect(screen.getByLabelText('Venda').value).toBe('pay-b')
    })

    it('recusa estorno acima do valor restante', () => {
        renderForm()

        fillAmount('40,01')
        submit()

        expect(screen.getByRole('alert').textContent.replace(/\s/g, ' ')).toBe('O valor restante para estorno é R$ 40,00.')
        expect(financeApi.createRefund).not.toHaveBeenCalled()
    })

    it.each(['', 'abc', '0', '1,234'])('recusa valor inválido %j', (amount) => {
        renderForm()

        fillAmount(amount)
        submit()

        expect(screen.getByRole('alert').textContent).toBe('Informe o valor estornado, com até duas casas decimais.')
        expect(financeApi.createRefund).not.toHaveBeenCalled()
    })

    it('exige uma venda selecionada', () => {
        renderForm()

        fireEvent.change(screen.getByLabelText('Venda'), { target: { value: '' } })
        fillAmount('10')
        submit()

        expect(screen.getByRole('alert').textContent).toBe('Selecione a venda que está sendo estornada.')
    })

    it('envia o estorno com valor normalizado, data em Fortaleza e motivo opcional', async () => {
        financeApi.createRefund.mockResolvedValue({})
        const { onSaved } = renderForm()

        fillAmount('R$ 40,00')
        fireEvent.change(screen.getByLabelText('Estornado em (Fortaleza)'), { target: { value: '2026-11-27T09:15' } })
        fireEvent.change(screen.getByLabelText('Motivo (opcional)'), { target: { value: '  Produto com defeito ' } })
        submit()

        await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Estorno financeiro registrado. O estoque não foi alterado.'))
        expect(financeApi.createRefund).toHaveBeenCalledWith({
            paymentId: 'pay-a',
            amount: '40.00',
            refundedAt: '2026-11-27T09:15:00-03:00',
            reason: 'Produto com defeito',
            idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/)
        })
    })

    it('mostra o erro do backend e reabilita o botão', async () => {
        financeApi.createRefund.mockRejectedValue({ response: { status: 409, data: { error: 'Estorno maior que o pagamento.' } } })
        renderForm()

        fillAmount('10')
        submit()

        expect((await screen.findByRole('alert')).textContent).toBe('Estorno maior que o pagamento.')
        expect(screen.getByRole('button', { name: 'Registrar estorno' }).disabled).toBe(false)
    })

    it('recusa valor no formato brasileiro acima do restante (R$ 1.000,00 numa venda de R$ 60,00)', () => {
        renderForm()

        fillAmount('R$ 1.000,00')
        submit()

        expect(screen.getByRole('alert').textContent).toBe('O valor restante para estorno é R$\u00a040,00.')
        expect(financeApi.createRefund).not.toHaveBeenCalled()
    })

    it('venda já estornada por inteiro não aceita novo estorno', () => {
        renderForm({ refunds: [{ payment_id: 'pay-a', amount: '60.00' }] })

        fillAmount('5')
        submit()

        expect(screen.getByRole('alert').textContent).toBe('Esta venda já foi estornada por inteiro.')
        expect(financeApi.createRefund).not.toHaveBeenCalled()
    })

    it('ao tentar de novo depois de uma falha, reenvia a mesma chave de idempotência', async () => {
        financeApi.createRefund.mockRejectedValueOnce({ response: { status: 500, data: {} } }).mockResolvedValueOnce({})
        const { onSaved } = renderForm()

        fillAmount('10')
        submit()
        await screen.findByRole('alert')
        submit()

        await waitFor(() => expect(onSaved).toHaveBeenCalled())
        const [first, retry] = financeApi.createRefund.mock.calls.map(([payload]) => payload.idempotencyKey)
        expect(first).toMatch(/^[0-9a-f-]{36}$/)
        expect(retry).toBe(first)
    })
})
