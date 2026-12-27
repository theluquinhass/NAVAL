// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../../services/productsApi.js', () => ({
    createSale: vi.fn()
}))

const productsApi = await import('../../../../services/productsApi.js')
const { default: SaleForm } = await import('./SaleForm.jsx')

const POMADA = { id: 'prod-1', name: 'Pomada', price: '25.90', stock: 2, is_active: true }
const GEL = { id: 'prod-2', name: 'Gel', price: '10.00', stock: 5, is_active: true }
const OLEO = { id: 'prod-3', name: 'Óleo inativo', price: '30.00', stock: 9, is_active: false }
const CERA = { id: 'prod-4', name: 'Cera sem estoque', price: '15.00', stock: 0, is_active: true }
const PRODUCTS = [POMADA, GEL, OLEO, CERA]

function renderForm(props = {}) {
    const onSaved = vi.fn()
    const onCancel = vi.fn()
    render(<SaleForm products={PRODUCTS} productsError="" onCancel={onCancel} onSaved={onSaved} {...props} />)
    return { onSaved, onCancel }
}

function productSelects() {
    return screen.getAllByLabelText('Produto')
}

function quantityInputs() {
    return screen.getAllByLabelText('Quantidade')
}

function total() {
    return screen.getByText(/Total calculado no servidor/).textContent.replace(/\s/g, ' ')
}

// fireEvent.submit skips jsdom's native constraint validation so the
// component's own validation (the one users hit on old browsers) runs.
function submit() {
    fireEvent.submit(screen.getByRole('button', { name: 'Registrar venda' }).closest('form'))
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('SaleForm', () => {
    it('oferece só produtos ativos com estoque e pré-seleciona o primeiro', () => {
        renderForm()

        const [select] = productSelects()
        const options = within(select).getAllByRole('option').map((option) => option.textContent)
        expect(options).toHaveLength(3)
        expect(options.some((text) => text.includes('Óleo inativo'))).toBe(false)
        expect(options.some((text) => text.includes('Cera sem estoque'))).toBe(false)
        expect(select.value).toBe('prod-1')
        expect(total()).toContain('25,90')
    })

    it('recalcula o total ao mudar quantidade e adicionar produto, e limita as linhas', () => {
        renderForm()

        fireEvent.change(quantityInputs()[0], { target: { value: '2' } })
        expect(total()).toContain('51,80')

        fireEvent.click(screen.getByRole('button', { name: 'Adicionar produto' }))
        fireEvent.change(productSelects()[1], { target: { value: 'prod-2' } })
        expect(total()).toContain('61,80')

        // Two available products, two rows: no more rows can be added.
        expect(screen.getByRole('button', { name: 'Adicionar produto' }).disabled).toBe(true)
        // The product chosen in one row is disabled in the other.
        const gelOption = within(productSelects()[0]).getAllByRole('option').find((option) => option.value === 'prod-2')
        expect(gelOption.disabled).toBe(true)

        fireEvent.click(screen.getAllByRole('button', { name: 'Remover' })[1])
        expect(productSelects()).toHaveLength(1)
        expect(total()).toContain('51,80')
        expect(screen.getByRole('button', { name: 'Remover' }).disabled).toBe(true)
    })

    it.each([
        ['0', 'Informe quantidades inteiras maiores que zero.'],
        ['1.5', 'Informe quantidades inteiras maiores que zero.'],
        ['3', 'Estoque insuficiente para Pomada.']
    ])('recusa quantidade %s sem chamar a API', (quantity, message) => {
        renderForm()

        fireEvent.change(quantityInputs()[0], { target: { value: quantity } })
        submit()

        expect(screen.getByRole('alert').textContent).toBe(message)
        expect(productsApi.createSale).not.toHaveBeenCalled()
    })

    it('exige produto selecionado em cada linha', () => {
        renderForm()

        fireEvent.click(screen.getByRole('button', { name: 'Adicionar produto' }))
        submit()

        expect(screen.getByRole('alert').textContent).toBe('Selecione um produto em cada linha.')
        expect(productsApi.createSale).not.toHaveBeenCalled()
    })

    it('envia itens, pagamento, data em Fortaleza e observação normalizados', async () => {
        productsApi.createSale.mockResolvedValue({})
        const { onSaved } = renderForm()

        fireEvent.change(quantityInputs()[0], { target: { value: '2' } })
        fireEvent.change(screen.getByLabelText('Forma de pagamento'), { target: { value: '  Dinheiro ' } })
        fireEvent.change(screen.getByLabelText('Vendido em (Fortaleza)'), { target: { value: '2026-11-25T10:30' } })
        fireEvent.change(screen.getByLabelText(/^Observação \(opcional\)/), { target: { value: '   ' } })
        submit()

        await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Venda registrada. Receita e estoque atualizados.'))
        expect(productsApi.createSale).toHaveBeenCalledWith({
            items: [{ productId: 'prod-1', quantity: 2 }],
            paymentMethod: 'Dinheiro',
            soldAt: '2026-11-25T10:30:00-03:00',
            note: null,
            idempotencyKey: expect.any(String)
        })
    })

    it('reenvia a mesma chave de idempotência ao tentar de novo após falha', async () => {
        productsApi.createSale
            .mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' })
            .mockResolvedValueOnce({})
        const { onSaved } = renderForm()

        submit()
        expect((await screen.findByRole('alert')).textContent)
            .toBe('Sem conexão com o servidor. Verifique a internet e tente novamente.')
        expect(screen.getByRole('button', { name: 'Registrar venda' }).disabled).toBe(false)

        submit()
        await waitFor(() => expect(onSaved).toHaveBeenCalled())

        const [first, second] = productsApi.createSale.mock.calls.map(([payload]) => payload.idempotencyKey)
        expect(first).toBeTruthy()
        expect(second).toBe(first)
    })

    it.each([
        ['quantidade', () => fireEvent.change(quantityInputs()[0], { target: { value: '2' } })],
        ['produto', () => fireEvent.change(productSelects()[0], { target: { value: 'prod-2' } })],
        ['linha adicionada', () => {
            fireEvent.click(screen.getByRole('button', { name: 'Adicionar produto' }))
            fireEvent.change(productSelects()[1], { target: { value: 'prod-2' } })
        }],
        ['forma de pagamento', () => fireEvent.change(screen.getByLabelText('Forma de pagamento'), { target: { value: 'Dinheiro' } })]
    ])('gera chave nova quando %s muda depois de um envio que falhou', async (_label, change) => {
        productsApi.createSale
            .mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' })
            .mockResolvedValueOnce({})
        const { onSaved } = renderForm()

        submit()
        await screen.findByRole('alert')
        change()
        submit()
        await waitFor(() => expect(onSaved).toHaveBeenCalled())

        const [first, second] = productsApi.createSale.mock.calls.map(([payload]) => payload.idempotencyKey)
        expect(first).toBeTruthy()
        expect(second).toBeTruthy()
        expect(second).not.toBe(first)
    })

    it('mantém a chave quando só a observação ou a data mudam depois de uma falha', async () => {
        productsApi.createSale
            .mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' })
            .mockResolvedValueOnce({})
        const { onSaved } = renderForm()

        submit()
        await screen.findByRole('alert')
        fireEvent.change(screen.getByLabelText(/^Observação \(opcional\)/), { target: { value: 'cliente fiel' } })
        fireEvent.change(screen.getByLabelText('Vendido em (Fortaleza)'), { target: { value: '2026-11-25T10:30' } })
        submit()
        await waitFor(() => expect(onSaved).toHaveBeenCalled())

        const [first, second] = productsApi.createSale.mock.calls.map(([payload]) => payload.idempotencyKey)
        expect(second).toBe(first)
    })

    it('mostra aviso quando não há produto vendável e o erro de carregamento dos produtos', () => {
        renderForm({ products: [OLEO, CERA], productsError: 'Não foi possível carregar os produtos.' })

        expect(screen.getByText('Cadastre produtos com estoque para registrar uma venda.')).toBeTruthy()
        expect(screen.getByRole('alert').textContent).toBe('Não foi possível carregar os produtos.')
        expect(screen.queryByRole('button', { name: 'Registrar venda' })).toBeNull()
    })

    it('chama onCancel ao cancelar', () => {
        const { onCancel } = renderForm()
        fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
        expect(onCancel).toHaveBeenCalled()
    })
})
