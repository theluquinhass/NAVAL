// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/servicesApi.js', () => ({
    listServices: vi.fn(),
    createService: vi.fn(),
    updateService: vi.fn(),
    deleteService: vi.fn()
}))

const servicesApi = await import('../../../services/servicesApi.js')
const { default: Services } = await import('./index.jsx')

const CORTE = { id: 'svc-1', name: 'Corte degradê', description: 'Máquina e tesoura', price: 35, duration: 30 }
const BARBA = { id: 'svc-2', name: 'Barba', description: '', price: 20.5, duration: 20 }

function fillForm({ name, price, duration, description }) {
    if (name !== undefined) fireEvent.change(screen.getByLabelText('Nome do serviço'), { target: { value: name } })
    if (description !== undefined) fireEvent.change(screen.getByLabelText('Descrição (opcional)'), { target: { value: description } })
    if (price !== undefined) fireEvent.change(screen.getByLabelText('Preço (R$)'), { target: { value: price } })
    if (duration !== undefined) fireEvent.change(screen.getByLabelText('Duração (minutos)'), { target: { value: duration } })
}

function submit() {
    fireEvent.submit(screen.getByLabelText('Nome do serviço').closest('form'))
}

function deferred() {
    let resolve
    const promise = new Promise((res) => { resolve = res })
    return { promise, resolve }
}

afterEach(() => {
    vi.restoreAllMocks()
    vi.clearAllMocks()
})

describe('Services – listagem', () => {
    it('limita nome e descrição aos tamanhos aceitos pela API', async () => {
        servicesApi.listServices.mockResolvedValue([])
        render(<Services />)
        await screen.findByText('Nenhum serviço cadastrado ainda')

        expect(screen.getByLabelText('Nome do serviço').maxLength).toBe(120)
        expect(screen.getByLabelText('Descrição (opcional)').maxLength).toBe(500)
    })

    it('mostra os serviços com preço em BRL, duração e descrição padrão', async () => {
        servicesApi.listServices.mockResolvedValue([CORTE, BARBA])
        render(<Services />)

        expect(await screen.findByText('Corte degradê')).toBeTruthy()
        expect(screen.getByText('2 serviços disponíveis para agendamento online.')).toBeTruthy()
        const barba = screen.getByText('Barba').closest('li')
        expect(within(barba).getByText('Sem descrição.')).toBeTruthy()
        expect(within(barba).getByText(/20,50/)).toBeTruthy()
        expect(within(barba).getByText('20 min')).toBeTruthy()
    })

    it('mostra o estado vazio quando não há serviços', async () => {
        servicesApi.listServices.mockResolvedValue([])
        render(<Services />)
        expect(await screen.findByText('Nenhum serviço cadastrado ainda')).toBeTruthy()
    })

    it('mostra o erro de carregamento e recarrega ao clicar em "Tentar novamente"', async () => {
        servicesApi.listServices
            .mockRejectedValueOnce({})
            .mockResolvedValueOnce([CORTE])
        render(<Services />)

        expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível carregar os serviços.')
        fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

        expect(await screen.findByText('Corte degradê')).toBeTruthy()
        expect(screen.queryByRole('alert')).toBeNull()
    })

    it('usa a mensagem do backend no erro de carregamento', async () => {
        servicesApi.listServices.mockRejectedValue({ response: { status: 409, data: { error: 'Banco fora do ar.' } } })
        render(<Services />)
        expect((await screen.findByRole('alert')).textContent).toBe('Banco fora do ar.')
    })
})

describe('Services – cadastro', () => {
    it('cria o serviço convertendo preço brasileiro e duração em número', async () => {
        servicesApi.listServices.mockResolvedValueOnce([]).mockResolvedValueOnce([CORTE])
        servicesApi.createService.mockResolvedValue(CORTE)
        render(<Services />)
        await screen.findByText('Nenhum serviço cadastrado ainda')

        fillForm({ name: 'Corte degradê', description: 'Máquina e tesoura', price: 'R$ 1.234,50', duration: '30' })
        submit()

        expect((await screen.findByRole('status')).textContent).toBe('Serviço cadastrado com sucesso.')
        expect(servicesApi.createService).toHaveBeenCalledWith({
            name: 'Corte degradê', description: 'Máquina e tesoura', price: 1234.5, duration: 30
        })
        expect(await screen.findByText('Corte degradê', { selector: 'h3' })).toBeTruthy()
        expect(screen.getByLabelText('Nome do serviço').value).toBe('')
    })

    it('recusa preço inválido sem chamar a API', async () => {
        servicesApi.listServices.mockResolvedValue([])
        render(<Services />)
        await screen.findByText('Nenhum serviço cadastrado ainda')

        for (const price of ['abc', '0', '10,999']) {
            fillForm({ name: 'Corte', price, duration: '30' })
            submit()
            expect(screen.getByRole('alert').textContent).toBe('Informe o preço com até duas casas decimais (ex.: 35,00).')
        }
        expect(servicesApi.createService).not.toHaveBeenCalled()
        expect(screen.getByLabelText('Nome do serviço').value).toBe('Corte')
    })

    it('mantém o formulário preenchido e mostra o erro do backend quando o cadastro falha', async () => {
        servicesApi.listServices.mockResolvedValue([])
        servicesApi.createService.mockRejectedValue({ response: { status: 400, data: { error: 'Duração inválida.' } } })
        render(<Services />)
        await screen.findByText('Nenhum serviço cadastrado ainda')

        fillForm({ name: 'Corte', price: '35', duration: '30' })
        submit()

        expect((await screen.findByRole('alert')).textContent).toBe('Duração inválida.')
        expect(screen.getByLabelText('Nome do serviço').value).toBe('Corte')
        expect(screen.getByRole('button', { name: 'Cadastrar serviço' }).disabled).toBe(false)
    })

    it('limita a duração a um dia, como o backend', async () => {
        servicesApi.listServices.mockResolvedValue([])
        render(<Services />)
        await screen.findByText('Nenhum serviço cadastrado ainda')

        expect(screen.getByLabelText('Duração (minutos)').max).toBe('1440')
    })

    it('desabilita o botão enquanto salva', async () => {
        const pending = deferred()
        servicesApi.listServices.mockResolvedValue([])
        servicesApi.createService.mockReturnValue(pending.promise)
        render(<Services />)
        await screen.findByText('Nenhum serviço cadastrado ainda')

        fillForm({ name: 'Corte', price: '35', duration: '30' })
        submit()

        expect(screen.getByRole('button', { name: 'Salvando...' }).disabled).toBe(true)
        await act(async () => { pending.resolve(CORTE) })
        expect(await screen.findByRole('button', { name: 'Cadastrar serviço' })).toBeTruthy()
    })
})

describe('Services – edição e exclusão', () => {
    it('preenche o formulário ao editar, envia updateService e permite cancelar', async () => {
        servicesApi.listServices.mockResolvedValue([CORTE])
        servicesApi.updateService.mockResolvedValue({ ...CORTE, price: 40 })
        render(<Services />)
        await screen.findByText('Corte degradê')

        fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
        expect(screen.getByRole('heading', { name: 'Editar serviço' })).toBeTruthy()
        expect(screen.getByLabelText('Nome do serviço').value).toBe('Corte degradê')
        expect(screen.getByLabelText('Preço (R$)').value).toBe('35')

        fireEvent.click(screen.getByRole('button', { name: 'Cancelar edição' }))
        expect(screen.getByRole('heading', { name: 'Cadastrar serviço' })).toBeTruthy()
        expect(screen.getByLabelText('Nome do serviço').value).toBe('')

        fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
        fillForm({ price: '40,00' })
        fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))

        expect((await screen.findByRole('status')).textContent).toBe('Serviço atualizado com sucesso.')
        expect(servicesApi.updateService).toHaveBeenCalledWith('svc-1', {
            name: 'Corte degradê', description: 'Máquina e tesoura', price: 40, duration: 30
        })
        expect(servicesApi.createService).not.toHaveBeenCalled()
    })

    it('não exclui quando o dono cancela a confirmação', async () => {
        servicesApi.listServices.mockResolvedValue([CORTE])
        vi.spyOn(window, 'confirm').mockReturnValue(false)
        render(<Services />)
        await screen.findByText('Corte degradê')

        fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))

        await waitFor(() => expect(window.confirm).toHaveBeenCalled())
        expect(window.confirm.mock.calls[0][0]).toContain('Excluir "Corte degradê"?')
        expect(servicesApi.deleteService).not.toHaveBeenCalled()
    })

    it('exclui o serviço em edição, limpa o formulário e recarrega a lista', async () => {
        servicesApi.listServices.mockResolvedValueOnce([CORTE]).mockResolvedValueOnce([])
        servicesApi.deleteService.mockResolvedValue()
        vi.spyOn(window, 'confirm').mockReturnValue(true)
        render(<Services />)
        await screen.findByText('Corte degradê')

        fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
        fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))

        expect((await screen.findByRole('status')).textContent).toBe('Serviço excluído com sucesso.')
        expect(servicesApi.deleteService).toHaveBeenCalledWith('svc-1')
        expect(screen.getByRole('heading', { name: 'Cadastrar serviço' })).toBeTruthy()
        expect(await screen.findByText('Nenhum serviço cadastrado ainda')).toBeTruthy()
    })

    it('mostra erro quando a exclusão falha', async () => {
        servicesApi.listServices.mockResolvedValue([CORTE])
        servicesApi.deleteService.mockRejectedValue({})
        vi.spyOn(window, 'confirm').mockReturnValue(true)
        render(<Services />)
        await screen.findByText('Corte degradê')

        fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))

        expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível excluir o serviço.')
        expect(screen.getByText('Corte degradê')).toBeTruthy()
    })
})
