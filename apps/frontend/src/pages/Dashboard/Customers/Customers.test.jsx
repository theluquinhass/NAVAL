// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProfileContext } from '../../../contexts/profileContext.js'
import FeedbackProvider from '../../../components/ui/FeedbackProvider.jsx'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../services/customersApi.js', () => ({
    listCustomers: vi.fn(),
    createCustomer: vi.fn(),
    updateCustomer: vi.fn(),
    getCustomerDetails: vi.fn(),
    setCustomerOptOut: vi.fn(),
    recordCustomerReminder: vi.fn(),
    deleteCustomer: vi.fn()
}))
vi.mock('../../../services/profileApi.js', () => ({
    getReturnReminderSettings: vi.fn(),
    updateReturnReminderSettings: vi.fn()
}))

const customersApi = await import('../../../services/customersApi.js')
const profileApi = await import('../../../services/profileApi.js')
const { default: Customers } = await import('./index.jsx')

const OPT_OUT = 'Se não quiser mais receber avisos, é só responder esta mensagem.'
const PROFILE = { name: 'Barbearia do Zé', slug: 'barbearia-do-ze' }
const ANA = {
    id: '11111111-1111-4111-8111-111111111111', name: 'Ana Souza', phone: '(84) 99999-1234',
    returnStatus: 'due', daysSinceVisit: 42, lastVisitAt: '2026-10-18T13:00:00.000Z', lastVisitService: 'Corte Tradicional',
    nextAppointmentAt: null, lastReminderAt: null, returnIntervalDays: 30, remindersOptOut: false,
    whatsappNumber: '5584999991234', phoneKind: 'mobile'
}

function details(customer, overrides = {}) {
    const { id, name, phone, ...returnInfo } = customer
    return { customer: { id, name, phone }, appointments: [], returnInfo: { ...returnInfo, ...overrides } }
}

function renderPage(path = '/dashboard/customers') {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <FeedbackProvider>
                <ProfileContext.Provider value={{ profile: PROFILE }}>
                    <Customers />
                </ProfileContext.Provider>
            </FeedbackProvider>
        </MemoryRouter>
    )
}

function deferred() {
    let resolve
    const promise = new Promise((res) => { resolve = res })
    return { promise, resolve }
}

afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
})

describe('Customers – busca', () => {
    it('ignora a resposta de uma busca antiga que chega depois da mais recente', async () => {
        vi.useFakeTimers()
        const first = deferred()
        const second = deferred()
        customersApi.listCustomers.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)

        renderPage()
        await act(async () => { vi.advanceTimersByTime(220) })
        expect(customersApi.listCustomers).toHaveBeenLastCalledWith('', { returnStatus: undefined })

        fireEvent.change(screen.getByLabelText('Buscar cliente'), { target: { value: 'bru' } })
        await act(async () => { vi.advanceTimersByTime(220) })
        expect(customersApi.listCustomers).toHaveBeenLastCalledWith('bru', { returnStatus: undefined })

        await act(async () => { second.resolve({ customers: [{ id: '2', name: 'Bruno', phone: '84 99999-0002' }], dueCount: 0 }) })
        await act(async () => { first.resolve({ customers: [{ id: '1', name: 'Ana', phone: '84 99999-0001' }], dueCount: 0 }) })

        expect(screen.getByText('Bruno')).toBeTruthy()
        expect(screen.queryByText('Ana')).toBeNull()
    })
})

describe('Customers – lista longa', () => {
    const BRUNO = { ...ANA, id: '22222222-2222-4222-8222-222222222222', name: 'Bruno Lima', phone: '(84) 99999-5678', returnStatus: 'ok' }

    it('mostra o total real e busca o resto da carteira em "Carregar mais clientes"', async () => {
        customersApi.listCustomers
            .mockResolvedValueOnce({ customers: [ANA], dueCount: 1, total: 2 })
            .mockResolvedValueOnce({ customers: [ANA, BRUNO], dueCount: 1, total: 2 })
        renderPage()

        expect(await screen.findByText('Ana Souza')).toBeTruthy()
        expect(screen.getByText('2 clientes')).toBeTruthy()
        expect(screen.getByText('Mostrando 1 de 2.')).toBeTruthy()

        fireEvent.click(screen.getByRole('button', { name: 'Carregar mais clientes' }))

        expect(await screen.findByText('Bruno Lima')).toBeTruthy()
        expect(customersApi.listCustomers).toHaveBeenLastCalledWith('', { returnStatus: undefined, offset: 1 })
        expect(screen.getAllByText('Ana Souza')).toHaveLength(1)
        expect(screen.queryByRole('button', { name: 'Carregar mais clientes' })).toBeNull()
    })

    it('mostra o erro de "Carregar mais" sem apagar a lista', async () => {
        customersApi.listCustomers
            .mockResolvedValueOnce({ customers: [ANA], dueCount: 1, total: 2 })
            .mockRejectedValueOnce({ response: { status: 500, data: {} } })
        renderPage()

        fireEvent.click(await screen.findByRole('button', { name: 'Carregar mais clientes' }))

        expect(await screen.findByText('Não foi possível concluir a solicitação agora. Tente novamente.')).toBeTruthy()
        expect(screen.getByText('Ana Souza')).toBeTruthy()
    })
})

describe('Customers – aviso de retorno', () => {
    it('filtra quem está para chamar, mostra o total e o selo dourado', async () => {
        customersApi.listCustomers.mockResolvedValue({ customers: [ANA], dueCount: 1 })

        renderPage()

        const dueFilter = await screen.findByRole('button', { name: 'Para chamar (1)' })
        expect(await screen.findByText('Há 42 dias')).toBeTruthy()

        fireEvent.click(dueFilter)

        await waitFor(() => expect(customersApi.listCustomers).toHaveBeenLastCalledWith('', { returnStatus: 'due' }))
        expect(dueFilter.getAttribute('aria-pressed')).toBe('true')
    })

    it('mostra a fila vazia quando ninguém precisa ser chamado', async () => {
        customersApi.listCustomers.mockResolvedValue({ customers: [], dueCount: 0 })

        renderPage()
        fireEvent.click(await screen.findByRole('button', { name: 'Para chamar (0)' }))

        expect(await screen.findByText('Ninguém para chamar agora')).toBeTruthy()
    })

    it('envia pelo WhatsApp e só registra depois do "sim", repetindo a mesma chave', async () => {
        customersApi.listCustomers.mockResolvedValue({ customers: [ANA], dueCount: 1 })
        customersApi.getCustomerDetails.mockResolvedValue(details(ANA))
        profileApi.getReturnReminderSettings.mockResolvedValue({
            returnIntervalDays: 30, reminderTemplate: null, defaultTemplate: 'Oi, {nome}! Aqui é {negocio}. Faz {dias} dias. Agende: {link}',
            optOutNotice: OPT_OUT
        })
        customersApi.recordCustomerReminder
            .mockRejectedValueOnce({ response: { status: 500, data: { error: 'falhou' } } })
            .mockResolvedValueOnce({ id: 'r1' })

        renderPage()
        fireEvent.click(await screen.findByRole('button', { name: /Ana Souza/ }))
        expect(await screen.findByText('Último atendimento há 42 dias · Corte Tradicional')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Chamar para agendar' }))

        const dialog = await screen.findByRole('dialog', { name: 'Chamar Ana Souza para agendar' })
        const message = await within(dialog).findByLabelText('Mensagem')
        expect(message.value).toBe(`Oi, Ana! Aqui é Barbearia do Zé. Faz 42 dias. Agende: ${window.location.origin}/book/barbearia-do-ze`)

        const whatsapp = within(dialog).getByRole('link', { name: 'Abrir WhatsApp' })
        const sent = `${message.value}\n\n${OPT_OUT}`
        expect(within(dialog).getByText(OPT_OUT)).toBeTruthy()
        expect(whatsapp.getAttribute('href')).toBe(`https://wa.me/5584999991234?text=${encodeURIComponent(sent)}`)
        fireEvent.click(whatsapp)

        expect(within(dialog).getByText('Você enviou a mensagem?')).toBeTruthy()
        fireEvent.click(within(dialog).getByRole('button', { name: 'Sim, enviei' }))
        fireEvent.click(await within(dialog).findByRole('button', { name: 'Tentar novamente' }))

        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
        const [firstCall, retryCall] = customersApi.recordCustomerReminder.mock.calls
        expect(firstCall[0]).toBe(ANA.id)
        expect(firstCall[1].message).toBe(sent)
        expect(retryCall[1].idempotencyKey).toBe(firstCall[1].idempotencyKey)
        expect(screen.getByRole('status').textContent).toContain('Aviso registrado')
    })

    it('não registra nada quando o barbeiro responde que não enviou', async () => {
        customersApi.listCustomers.mockResolvedValue({ customers: [ANA], dueCount: 1 })
        customersApi.getCustomerDetails.mockResolvedValue(details(ANA))
        profileApi.getReturnReminderSettings.mockResolvedValue({ returnIntervalDays: 30, reminderTemplate: 'Volte: {link}', defaultTemplate: 'x {link}' })

        renderPage()
        fireEvent.click(await screen.findByRole('button', { name: /Ana Souza/ }))
        fireEvent.click(await screen.findByRole('button', { name: 'Chamar para agendar' }))
        const dialog = await screen.findByRole('dialog')
        fireEvent.click(await within(dialog).findByRole('link', { name: 'Abrir WhatsApp' }))
        fireEvent.click(within(dialog).getByRole('button', { name: 'Não enviei' }))

        expect(screen.queryByRole('dialog')).toBeNull()
        expect(customersApi.recordCustomerReminder).not.toHaveBeenCalled()
    })

    it('desabilita o envio para telefone inválido e explica o motivo', async () => {
        const invalid = { ...ANA, whatsappNumber: null, phoneKind: 'invalid' }
        customersApi.listCustomers.mockResolvedValue({ customers: [invalid], dueCount: 1 })
        customersApi.getCustomerDetails.mockResolvedValue(details(invalid))

        renderPage()
        fireEvent.click(await screen.findByRole('button', { name: /Ana Souza/ }))

        expect((await screen.findByRole('button', { name: 'Chamar para agendar' })).disabled).toBe(true)
        expect(screen.getByRole('note').textContent).toContain('Telefone inválido')
    })

    it('cliente agendado não tem botão de aviso e mostra o próximo horário', async () => {
        const scheduled = { ...ANA, returnStatus: 'scheduled', nextAppointmentAt: '2026-11-30T13:00:00.000Z' }
        customersApi.listCustomers.mockResolvedValue({ customers: [scheduled], dueCount: 0 })
        customersApi.getCustomerDetails.mockResolvedValue(details(scheduled))

        renderPage()
        expect(await screen.findByText('Agendado 30/11')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: /Ana Souza/ }))

        expect(await screen.findByText('Próximo horário: 30/11 às 10:00.')).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Chamar para agendar' })).toBeNull()
    })
})

describe('Customers – configurar aviso de retorno', () => {
    const DEFAULT = 'Oi, {nome}! Aqui é {negocio}. Já faz {dias} dias. Agende: {link}.'

    async function openSettings(settings) {
        customersApi.listCustomers.mockResolvedValue({ customers: [], dueCount: 0 })
        profileApi.getReturnReminderSettings.mockResolvedValue({ returnIntervalDays: 30, reminderTemplate: null, defaultTemplate: DEFAULT, ...settings })
        profileApi.updateReturnReminderSettings.mockResolvedValue({})
        renderPage()
        fireEvent.click(await screen.findByRole('button', { name: 'Aviso de retorno' }))
        return screen.findByRole('dialog', { name: 'Aviso de retorno' })
    }

    it('mostra os modelos já preenchidos, sem chaves, e salva o escolhido', async () => {
        const dialog = await openSettings()

        const friendly = await within(dialog).findByRole('radio', { name: /Amigável/ })
        expect(friendly.checked).toBe(true)
        expect(friendly.closest('label').textContent).toContain('Oi, João! Aqui é Barbearia do Zé. Já faz 30 dias.')
        expect(within(dialog).queryByRole('textbox')).toBeNull()

        fireEvent.click(within(dialog).getByRole('radio', { name: /Curta/ }))
        fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))

        await waitFor(() => expect(profileApi.updateReturnReminderSettings).toHaveBeenCalled())
        const [payload] = profileApi.updateReturnReminderSettings.mock.calls[0]
        expect(payload.returnIntervalDays).toBe(30)
        expect(payload.reminderTemplate).toContain('Bora dar aquele trato no visual?')
    })

    it('salva null quando o modelo escolhido é a mensagem padrão', async () => {
        const dialog = await openSettings({ reminderTemplate: 'Volte: {link}' })

        fireEvent.click(await within(dialog).findByRole('radio', { name: /Amigável/ }))
        fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))

        await waitFor(() => expect(profileApi.updateReturnReminderSettings).toHaveBeenCalledWith({ returnIntervalDays: 30, reminderTemplate: null }))
    })

    it('abre a mensagem própria salva, insere campos por botão e coloca o link se faltar', async () => {
        const dialog = await openSettings({ reminderTemplate: 'Volte: {link}' })

        expect((await within(dialog).findByRole('radio', { name: /Escrever a minha/ })).checked).toBe(true)
        const textarea = within(dialog).getByLabelText('Sua mensagem')
        expect(textarea.value).toBe('Volte: {link}')

        fireEvent.change(textarea, { target: { value: 'Oi, ! Volte logo.' } })
        textarea.setSelectionRange(4, 4)
        fireEvent.click(within(dialog).getByRole('button', { name: '+ Nome do cliente' }))
        expect(textarea.value).toBe('Oi, {nome}! Volte logo.')
        expect(within(dialog).getByText('Oi, João! Volte logo. Agende aqui: ' + `${window.location.origin}/book/barbearia-do-ze`)).toBeTruthy()

        fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))
        await waitFor(() => expect(profileApi.updateReturnReminderSettings).toHaveBeenCalledWith({
            returnIntervalDays: 30, reminderTemplate: 'Oi, {nome}! Volte logo. Agende aqui: {link}'
        }))
    })

    it('começa a mensagem própria a partir do modelo escolhido', async () => {
        const dialog = await openSettings()

        fireEvent.click(await within(dialog).findByRole('radio', { name: /Escrever a minha/ }))

        expect(within(dialog).getByLabelText('Sua mensagem').value).toBe(DEFAULT)
    })

    it('explica e não salva quando sobra um campo que não existe', async () => {
        const dialog = await openSettings({ reminderTemplate: 'Oi, {cliente}! {link}' })

        fireEvent.click(await within(dialog).findByRole('button', { name: 'Salvar' }))

        expect((await within(dialog).findByRole('alert')).textContent).toContain('“{cliente}” não é preenchido automaticamente')
        expect(profileApi.updateReturnReminderSettings).not.toHaveBeenCalled()
    })

    it('exclui o cliente depois de confirmar e tira ele da tela', async () => {
        customersApi.listCustomers
            .mockResolvedValueOnce({ customers: [ANA], dueCount: 1 })
            .mockResolvedValue({ customers: [], dueCount: 0 })
        customersApi.getCustomerDetails.mockResolvedValue(details(ANA))
        customersApi.deleteCustomer.mockResolvedValue()

        renderPage()
        fireEvent.click(await screen.findByRole('button', { name: /Ana Souza/ }))
        fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }))

        const dialog = await screen.findByRole('alertdialog', { name: 'Excluir Ana Souza?' })
        expect(dialog.textContent).toContain('Cliente removido')
        fireEvent.click(within(dialog).getByRole('button', { name: 'Excluir cliente' }))

        await waitFor(() => expect(customersApi.deleteCustomer).toHaveBeenCalledWith(ANA.id))
        expect(await screen.findByText('Cliente excluído.')).toBeTruthy()
        await waitFor(() => expect(screen.queryByRole('heading', { name: 'Ana Souza' })).toBeNull())
    })

    it('não exclui quando o dono cancela a confirmação', async () => {
        customersApi.listCustomers.mockResolvedValue({ customers: [ANA], dueCount: 1 })
        customersApi.getCustomerDetails.mockResolvedValue(details(ANA))

        renderPage()
        fireEvent.click(await screen.findByRole('button', { name: /Ana Souza/ }))
        fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }))
        fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancelar' }))

        expect(customersApi.deleteCustomer).not.toHaveBeenCalled()
    })
})

describe('Customers – erro no histórico', () => {
    const HISTORY_ERROR = 'Não foi possível concluir a solicitação agora. Tente novamente.'

    it('recarrega o histórico com "Tentar novamente" sem trocar de cliente', async () => {
        const retry = deferred()
        customersApi.listCustomers.mockResolvedValue({ customers: [ANA], dueCount: 1 })
        customersApi.getCustomerDetails
            .mockRejectedValueOnce({ response: { status: 500, data: {} } })
            .mockReturnValueOnce(retry.promise)

        renderPage()
        fireEvent.click(await screen.findByRole('button', { name: /Ana Souza/ }))
        expect((await screen.findByRole('alert')).textContent).toBe(HISTORY_ERROR)
        fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))

        expect(screen.queryByText(HISTORY_ERROR)).toBeNull()
        expect(screen.getByText('Carregando histórico...')).toBeTruthy()
        await act(async () => { retry.resolve(details(ANA)) })
        expect(screen.getByText('Ainda não há atendimentos associados a este cliente.')).toBeTruthy()
        expect(customersApi.getCustomerDetails).toHaveBeenCalledTimes(2)
    })

    it('apaga o erro antigo quando o histórico recarrega depois de editar o cliente', async () => {
        customersApi.listCustomers.mockResolvedValue({ customers: [ANA], dueCount: 1 })
        customersApi.getCustomerDetails
            .mockRejectedValueOnce({ response: { status: 500, data: {} } })
            .mockResolvedValueOnce(details(ANA))
        customersApi.updateCustomer.mockResolvedValue({ id: ANA.id, name: ANA.name, phone: ANA.phone })

        renderPage()
        fireEvent.click(await screen.findByRole('button', { name: /Ana Souza/ }))
        await screen.findByText(HISTORY_ERROR)
        fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
        fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))

        expect(await screen.findByText('Ainda não há atendimentos associados a este cliente.')).toBeTruthy()
        expect(screen.queryByText(HISTORY_ERROR)).toBeNull()
    })
})

describe('Clientes – link do Início', () => {
    it('abre direto no filtro "Para chamar" com ?filtro=chamar', async () => {
        customersApi.listCustomers.mockResolvedValue({ customers: [ANA], dueCount: 1 })
        renderPage('/dashboard/customers?filtro=chamar')

        const dueFilter = await screen.findByRole('button', { name: 'Para chamar (1)' })
        expect(dueFilter.getAttribute('aria-pressed')).toBe('true')
        await waitFor(() => expect(customersApi.listCustomers).toHaveBeenCalledWith('', { returnStatus: 'due' }))
    })
})
