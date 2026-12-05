// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/productsApi.js', () => ({
    listProducts: vi.fn(),
    createProduct: vi.fn(),
    updateProduct: vi.fn(),
    setProductActive: vi.fn(),
    deleteProduct: vi.fn()
}))

const productsApi = await import('../../../services/productsApi.js')
const { default: Products } = await import('./index.jsx')

const POMADA = {
    id: 'prod-1', name: 'Pomada modeladora', description: 'Efeito matte', price: 25.9, cost: 12,
    sku: 'POMADA-01', stock: 2, low_stock_threshold: 3, is_active: true
}
const OLEO = {
    id: 'prod-2', name: 'Óleo de barba', description: null, price: 30, cost: null,
    sku: null, stock: 10, low_stock_threshold: null, is_active: false
}

function MovementsProbe() {
    const location = useLocation()
    return <p>Movimentações {location.search}</p>
}

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/dashboard/products']}>
            <Routes>
                <Route path="/dashboard/products" element={<Products />} />
                <Route path="/dashboard/products/movements" element={<MovementsProbe />} />
            </Routes>
        </MemoryRouter>
    )
}

function row(name) {
    return screen.getByText(name).closest('tr')
}

function fill(label, value) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
})

describe('Products – listagem', () => {
    it('mostra preço, custo, estoque, status e placeholders de campos vazios', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA, OLEO])
        renderPage()

        await screen.findByText('Pomada modeladora')
        expect(screen.getByText('2 produto(s) cadastrado(s). O estoque vem do histórico de movimentações.')).toBeTruthy()

        const pomada = row('Pomada modeladora')
        expect(within(pomada).getByText(/25,90/)).toBeTruthy()
        expect(within(pomada).getByText('Ativo')).toBeTruthy()
        expect(within(pomada).getByRole('button', { name: 'Desativar' })).toBeTruthy()

        const oleo = row('Óleo de barba')
        expect(within(oleo).getAllByText('—')).toHaveLength(2)
        expect(within(oleo).getByText('Inativo')).toBeTruthy()
        expect(within(oleo).getByRole('button', { name: 'Ativar' })).toBeTruthy()
    })

    it('mostra o estado vazio e desabilita "Registrar movimentação" sem produtos', async () => {
        productsApi.listProducts.mockResolvedValue([])
        renderPage()

        expect(await screen.findByText('Nenhum produto cadastrado')).toBeTruthy()
        expect(screen.getByRole('button', { name: 'Registrar movimentação' }).disabled).toBe(true)
    })

    it('mostra erro de carregamento e recarrega com "Tentar novamente"', async () => {
        productsApi.listProducts.mockRejectedValueOnce({}).mockResolvedValueOnce([POMADA])
        renderPage()

        expect(within(await screen.findByRole('alert')).getByText('Não foi possível carregar os produtos.')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

        expect(await screen.findByText('Pomada modeladora')).toBeTruthy()
        expect(screen.queryByRole('alert')).toBeNull()
    })
})

describe('Products – formulário', () => {
    it('cadastra produto normalizando preço/custo brasileiros e campos opcionais', async () => {
        productsApi.listProducts.mockResolvedValueOnce([]).mockResolvedValueOnce([POMADA])
        productsApi.createProduct.mockResolvedValue(POMADA)
        renderPage()
        await screen.findByText('Nenhum produto cadastrado')

        fireEvent.click(screen.getByRole('button', { name: 'Novo produto' }))
        fill('Nome', '  Pomada modeladora  ')
        fill('Preço de venda (R$)', 'R$ 25,90')
        fill('Custo (R$, opcional)', '0')
        fireEvent.click(screen.getByRole('button', { name: 'Cadastrar produto' }))

        expect((await screen.findByRole('status')).textContent).toBe('Produto cadastrado.')
        expect(productsApi.createProduct).toHaveBeenCalledWith({
            name: 'Pomada modeladora', description: null, price: '25.90', cost: '0.00', sku: null, lowStockThreshold: null
        })
        expect(screen.queryByLabelText('Nome')).toBeNull()
        expect(await screen.findByText('Pomada modeladora')).toBeTruthy()
    })

    it.each([
        [{ name: '   ', price: '10' }, 'Informe o nome do produto.'],
        [{ name: 'Gel', price: '0' }, 'Informe o preço com até duas casas decimais.'],
        [{ name: 'Gel', price: '10', cost: '-1' }, 'O custo deve ser zero ou um valor com até duas casas decimais.'],
        [{ name: 'Gel', price: '10', threshold: '2.5' }, 'O limite de estoque baixo deve ser um número inteiro.']
    ])('recusa entrada inválida %o sem chamar a API', async (values, message) => {
        productsApi.listProducts.mockResolvedValue([])
        renderPage()
        await screen.findByText('Nenhum produto cadastrado')

        fireEvent.click(screen.getByRole('button', { name: 'Novo produto' }))
        fill('Nome', values.name)
        fill('Preço de venda (R$)', values.price)
        if (values.cost !== undefined) fill('Custo (R$, opcional)', values.cost)
        if (values.threshold !== undefined) fill('Alerta de estoque baixo (opcional)', values.threshold)
        fireEvent.submit(screen.getByLabelText('Nome').closest('form'))

        expect(screen.getByRole('alert').textContent).toBe(message)
        expect(productsApi.createProduct).not.toHaveBeenCalled()
    })

    it('edita um produto com os valores atuais e envia updateProduct', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA])
        productsApi.updateProduct.mockResolvedValue(POMADA)
        renderPage()
        await screen.findByText('Pomada modeladora')

        fireEvent.click(within(row('Pomada modeladora')).getByRole('button', { name: 'Editar' }))
        expect(screen.getByRole('heading', { name: 'Editar produto' })).toBeTruthy()
        expect(screen.getByLabelText('SKU (opcional)').value).toBe('POMADA-01')
        expect(screen.getByLabelText('Alerta de estoque baixo (opcional)').value).toBe('3')

        fill('Preço de venda (R$)', '27,50')
        fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))

        expect((await screen.findByRole('status')).textContent).toBe('Produto atualizado.')
        expect(productsApi.updateProduct).toHaveBeenCalledWith('prod-1', {
            name: 'Pomada modeladora', description: 'Efeito matte', price: '27.50', cost: '12.00', sku: 'POMADA-01', lowStockThreshold: 3
        })
    })

    it('mantém o formulário aberto e mostra o erro do backend ao falhar', async () => {
        productsApi.listProducts.mockResolvedValue([])
        productsApi.createProduct.mockRejectedValue({ response: { status: 409, data: { error: 'SKU já usado.' } } })
        renderPage()
        await screen.findByText('Nenhum produto cadastrado')

        fireEvent.click(screen.getByRole('button', { name: 'Novo produto' }))
        fill('Nome', 'Gel')
        fill('Preço de venda (R$)', '10')
        fireEvent.click(screen.getByRole('button', { name: 'Cadastrar produto' }))

        expect((await screen.findByRole('alert')).textContent).toBe('SKU já usado.')
        expect(screen.getByLabelText('Nome').value).toBe('Gel')

        fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
        expect(screen.queryByLabelText('Nome')).toBeNull()
    })
})

describe('Products – ações da linha', () => {
    it('desativa um produto ativo e recarrega a lista', async () => {
        productsApi.listProducts.mockResolvedValueOnce([POMADA]).mockResolvedValueOnce([{ ...POMADA, is_active: false }])
        productsApi.setProductActive.mockResolvedValue({})
        renderPage()
        await screen.findByText('Pomada modeladora')

        fireEvent.click(within(row('Pomada modeladora')).getByRole('button', { name: 'Desativar' }))

        expect((await screen.findByRole('status')).textContent).toBe('Produto desativado.')
        expect(productsApi.setProductActive).toHaveBeenCalledWith('prod-1', false)
        expect(await within(row('Pomada modeladora')).findByText('Inativo')).toBeTruthy()
    })

    it('mostra o erro do backend quando a exclusão é recusada (produto com histórico)', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA])
        productsApi.deleteProduct.mockRejectedValue({ response: { status: 409, data: { error: 'Produto com histórico; desative-o.' } } })
        vi.spyOn(window, 'confirm').mockReturnValue(true)
        renderPage()
        await screen.findByText('Pomada modeladora')

        fireEvent.click(within(row('Pomada modeladora')).getByRole('button', { name: 'Excluir' }))

        expect(within(await screen.findByRole('alert')).getByText('Produto com histórico; desative-o.')).toBeTruthy()
        expect(productsApi.deleteProduct).toHaveBeenCalledWith('prod-1')
        expect(screen.getByText('Pomada modeladora')).toBeTruthy()
    })

    it('não exclui quando a confirmação é cancelada', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA])
        vi.spyOn(window, 'confirm').mockReturnValue(false)
        renderPage()
        await screen.findByText('Pomada modeladora')

        fireEvent.click(within(row('Pomada modeladora')).getByRole('button', { name: 'Excluir' }))

        await waitFor(() => expect(window.confirm).toHaveBeenCalled())
        expect(productsApi.deleteProduct).not.toHaveBeenCalled()
    })

    it('abre as movimentações filtradas pelo produto', async () => {
        productsApi.listProducts.mockResolvedValue([POMADA])
        renderPage()
        await screen.findByText('Pomada modeladora')

        fireEvent.click(within(row('Pomada modeladora')).getByRole('button', { name: 'Movimentar' }))

        expect(await screen.findByText('Movimentações ?productId=prod-1')).toBeTruthy()
    })
})
