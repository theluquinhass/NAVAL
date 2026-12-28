// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../../services/productsApi.js', () => ({
    listProducts: vi.fn(),
    listMovements: vi.fn(),
    recordMovement: vi.fn()
}))

const productsApi = await import('../../../../services/productsApi.js')
const { default: ProductsMovements } = await import('./index.jsx')
const { formatDateTime } = await import('../../../../utils/dashboard.js')

const POMADA = { id: 'prod-1', name: 'Pomada', cost: '12.00', stock: 4 }
const GEL = { id: 'prod-2', name: 'Gel', cost: null, stock: 0 }
const MOVEMENTS = [
    { id: 'm1', product_id: 'prod-1', movement_type: 'entry', direction: 1, quantity: 5, created_at: '2026-11-25T13:00:00.000Z', reason: null, note: 'Fornecedor X' },
    { id: 'm2', product_id: 'prod-1', movement_type: 'sale', direction: -1, quantity: 1, created_at: '2026-11-26T13:00:00.000Z', reason: null, note: null },
    { id: 'm3', product_id: 'gone', movement_type: 'adjustment', direction: -1, quantity: 2, created_at: '2026-11-27T13:00:00.000Z', reason: 'Quebra', note: null }
]

const page = (movements, total = movements.length) => ({ movements, total })

function renderPage(url = '/dashboard/products/movements') {
    return render(
        <MemoryRouter initialEntries={[url]}>
            <ProductsMovements />
        </MemoryRouter>
    )
}

function change(label, value) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function submit() {
    fireEvent.submit(screen.getByRole('button', { name: 'Registrar movimentação' }).closest('form'))
}

async function openForm() {
    fireEvent.click(await screen.findByRole('button', { name: 'Nova movimentação' }))
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('Movimentações – histórico', () => {
    it('lista movimentações com tipo, sinal, motivo, observação e produto removido', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA, GEL])
        productsApi.listMovements.mockResolvedValue(page(MOVEMENTS))
        renderPage()

        expect(await screen.findByText('Pomada · entrada')).toBeTruthy()
        expect(screen.getByText('3 movimentação(ões) no filtro selecionado.')).toBeTruthy()
        expect(screen.getByText('+5')).toBeTruthy()
        expect(screen.getByText('Fornecedor X')).toBeTruthy()
        expect(screen.getByText('Pomada · venda')).toBeTruthy()
        const removed = screen.getByText('Produto removido · ajuste').closest('li')
        expect(within(removed).getByText(/Quebra/)).toBeTruthy()
        expect(within(removed).getByText('−2')).toBeTruthy()
        expect(productsApi.listMovements).toHaveBeenCalledWith(null)
        expect(screen.queryByRole('button', { name: /Carregar mais/ })).toBeNull()
    })

    it('carrega o resto do histórico além da primeira página', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA, GEL])
        productsApi.listMovements.mockResolvedValueOnce(page(MOVEMENTS.slice(0, 2), 3))
        renderPage()

        expect(await screen.findByText('3 movimentação(ões) no filtro selecionado.')).toBeTruthy()
        expect(screen.getByText('Mostrando 2 de 3.')).toBeTruthy()
        productsApi.listMovements.mockResolvedValueOnce(page(MOVEMENTS.slice(1), 3))
        fireEvent.click(screen.getByRole('button', { name: 'Carregar mais movimentações' }))

        expect(await screen.findByText('Produto removido · ajuste')).toBeTruthy()
        expect(productsApi.listMovements).toHaveBeenLastCalledWith(null, { offset: 2 })
        expect(screen.getAllByText('Pomada · venda')).toHaveLength(1)
        expect(screen.queryByRole('button', { name: 'Carregar mais movimentações' })).toBeNull()
    })

    it('enquanto o histórico recarrega depois de salvar, "Carregar mais" fica desativado', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA, GEL])
        productsApi.listMovements.mockResolvedValueOnce(page(MOVEMENTS.slice(0, 2), 3))
        productsApi.recordMovement.mockResolvedValue({})
        renderPage()
        await screen.findByText('Mostrando 2 de 3.')

        let finishReload
        productsApi.listMovements.mockReturnValueOnce(new Promise((resolve) => { finishReload = resolve }))
        await openForm()
        change('Produto', 'prod-1')
        change('Quantidade', '1')
        submit()
        await screen.findByText('Estoque atualizado.')

        const button = screen.getByRole('button', { name: 'Carregar mais movimentações' })
        expect(button.disabled).toBe(true)
        finishReload(page(MOVEMENTS.slice(0, 2), 4))
        await waitFor(() => expect(screen.getByRole('button', { name: 'Carregar mais movimentações' }).disabled).toBe(false))
    })

    it('mostra a data da venda, não a do cadastro', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA])
        productsApi.listMovements.mockResolvedValue(page([
            { ...MOVEMENTS[1], created_at: '2026-12-01T20:55:00.000Z', occurred_at: '2026-11-19T13:30:00.000Z' }
        ]))
        renderPage()

        const sale = (await screen.findByText('Pomada · venda')).closest('li')
        expect(within(sale).getByText(formatDateTime('2026-11-19T13:30:00.000Z'))).toBeTruthy()
        expect(within(sale).queryByText(formatDateTime('2026-12-01T20:55:00.000Z'))).toBeNull()
    })

    it('aplica o filtro vindo da URL e recarrega ao trocar de produto', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA, GEL])
        productsApi.listMovements.mockResolvedValue(page([]))
        renderPage('/dashboard/products/movements?productId=prod-1')

        expect(await screen.findByText('Nenhuma movimentação registrada.')).toBeTruthy()
        expect(productsApi.listMovements).toHaveBeenCalledWith('prod-1')
        expect(screen.getByLabelText('Filtrar por produto').value).toBe('prod-1')

        change('Filtrar por produto', 'prod-2')
        await waitFor(() => expect(productsApi.listMovements).toHaveBeenLastCalledWith('prod-2'))
    })

    it('mostra erro de carregamento e recarrega com "Tentar novamente"', async () => {
        productsApi.listProducts.mockRejectedValueOnce({}).mockResolvedValue([POMADA])
        productsApi.listMovements.mockResolvedValue(page([]))
        renderPage()

        expect(within(await screen.findByRole('alert')).getByText('Não foi possível carregar as movimentações.')).toBeTruthy()
        expect(screen.getByRole('button', { name: 'Nova movimentação' }).disabled).toBe(true)

        fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
        expect(await screen.findByText('Nenhuma movimentação registrada.')).toBeTruthy()
        expect(screen.queryByRole('alert')).toBeNull()
    })
})

describe('Movimentações – formulário', () => {
    it('registra uma entrada mostrando a despesa estimada pelo custo', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA, GEL])
        productsApi.listMovements.mockResolvedValue(page([]))
        productsApi.recordMovement.mockResolvedValue({})
        renderPage('/dashboard/products/movements?productId=prod-1')
        await openForm()

        expect(screen.getByLabelText('Produto').value).toBe('prod-1')
        change('Quantidade', '3')
        expect(screen.getByText(/Despesa gerada em Vendas e compras/).textContent.replace(/\s/g, ' ')).toContain('R$ 36,00')
        change(/^Observação \(opcional\)/, '  NF 123 ')
        submit()

        expect((await screen.findByRole('status')).textContent).toBe('Estoque atualizado.')
        expect(productsApi.recordMovement).toHaveBeenCalledWith({
            productId: 'prod-1', movementType: 'entry', quantity: 3, direction: null, reason: null, note: 'NF 123',
            idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/)
        })
        expect(screen.queryByLabelText('Quantidade')).toBeNull()
    })

    it('bloqueia entrada de produto sem custo', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA, GEL])
        productsApi.listMovements.mockResolvedValue(page([]))
        renderPage('/dashboard/products/movements?productId=prod-2')
        await openForm()

        expect(screen.getByText('Defina o custo do produto para registrar a entrada como despesa.')).toBeTruthy()
        change('Quantidade', '2')
        submit()

        expect(screen.getByRole('alert').textContent).toBe('Cadastre um custo maior que zero neste produto antes de registrar a entrada.')
        expect(productsApi.recordMovement).not.toHaveBeenCalled()
    })

    it('exige motivo em ajustes e envia a direção escolhida', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA, GEL])
        productsApi.listMovements.mockResolvedValue(page([]))
        productsApi.recordMovement.mockResolvedValue({})
        renderPage('/dashboard/products/movements?productId=prod-2')
        await openForm()

        change('Tipo', 'adjustment')
        change('Quantidade', '1')
        submit()
        expect(screen.getByRole('alert').textContent).toBe('Ajustes de estoque exigem motivo.')

        change('Direção', '-1')
        change('Motivo (obrigatório)', ' Avaria ')
        submit()

        await waitFor(() => expect(productsApi.recordMovement).toHaveBeenCalledWith({
            productId: 'prod-2', movementType: 'adjustment', quantity: 1, direction: -1, reason: 'Avaria', note: null,
            idempotencyKey: expect.any(String)
        }))
    })

    it.each(['0', '1.5', ''])('recusa quantidade %j', async (quantity) => {
        productsApi.listProducts.mockResolvedValue([POMADA])
        productsApi.listMovements.mockResolvedValue(page([]))
        renderPage('/dashboard/products/movements?productId=prod-1')
        await openForm()

        change('Quantidade', quantity)
        submit()

        expect(screen.getByRole('alert').textContent).toBe('Informe uma quantidade inteira maior que zero.')
    })

    it('exige produto selecionado', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA])
        productsApi.listMovements.mockResolvedValue(page([]))
        renderPage()
        await openForm()

        change('Produto', '')
        change('Quantidade', '1')
        submit()

        expect(screen.getByRole('alert').textContent).toBe('Selecione o produto.')
    })

    it('mostra o erro do backend e mantém o formulário', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA])
        productsApi.listMovements.mockResolvedValue(page([]))
        productsApi.recordMovement.mockRejectedValue({ response: { status: 409, data: { error: 'Estoque ficaria negativo.' } } })
        renderPage('/dashboard/products/movements?productId=prod-1')
        await openForm()

        change('Quantidade', '1')
        submit()

        expect((await screen.findByRole('alert')).textContent).toBe('Estoque ficaria negativo.')
        expect(screen.getByLabelText('Quantidade').value).toBe('1')
    })

    it('reenvia a mesma chave depois de uma falha e gera outra se a quantidade mudar', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA])
        productsApi.listMovements.mockResolvedValue(page([]))
        productsApi.recordMovement.mockRejectedValue({ code: 'ERR_NETWORK' })
        renderPage('/dashboard/products/movements?productId=prod-1')
        await openForm()
        const sentKey = (index) => productsApi.recordMovement.mock.calls[index][0].idempotencyKey
        async function submitAndFail(times) {
            submit()
            await screen.findByRole('alert')
            expect(productsApi.recordMovement).toHaveBeenCalledTimes(times)
        }

        change('Quantidade', '3')
        await submitAndFail(1)
        change(/^Observação \(opcional\)/, 'NF 9')
        await submitAndFail(2)
        expect(sentKey(1)).toBe(sentKey(0))

        change('Quantidade', '4')
        await submitAndFail(3)
        expect(sentKey(2)).not.toBe(sentKey(0))
    })
})
