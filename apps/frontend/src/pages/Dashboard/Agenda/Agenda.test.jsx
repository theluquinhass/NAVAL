// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { ProfileContext } from '../../../contexts/profileContext.js'
import FeedbackProvider from '../../../components/ui/FeedbackProvider.jsx'
import { fortalezaToday } from '../../../utils/dashboard.js'
import { getWeekDays, getWeekRange } from './agendaDateTime.js'

vi.mock('../../../services/schedulingApi.js', () => ({
    getAppointments: vi.fn(),
    createPrivateAppointment: vi.fn(),
    getPublicAvailability: vi.fn(),
    updateAppointmentStatus: vi.fn()
}))
vi.mock('../../../services/servicesApi.js', () => ({
    listServices: vi.fn()
}))
vi.mock('../../../services/customersApi.js', () => ({
    listCustomers: vi.fn(async () => ({ customers: [], dueCount: 0 }))
}))
vi.mock('../../../services/scheduleBlocksApi.js', () => ({
    listScheduleBlocks: vi.fn(async () => []),
    createScheduleBlock: vi.fn(),
    deleteScheduleBlock: vi.fn()
}))
// The page imports a constant from useBookingNotifications, which pulls
// notificationApi -> api.js -> lib/supabase.js; mock it so no .env is needed.
vi.mock('../../../services/notificationApi.js', () => ({
    getNewBookings: vi.fn(),
    getNotificationSettings: vi.fn(),
    saveNotificationSettings: vi.fn()
}))

const scheduling = await import('../../../services/schedulingApi.js')
const { listServices } = await import('../../../services/servicesApi.js')
const { default: Agenda } = await import('./index.jsx')

beforeAll(() => {
    // jsdom does not implement modal dialogs.
    HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
    HTMLDialogElement.prototype.close = function close() { this.open = false }
})

beforeEach(() => {
    scheduling.getAppointments.mockResolvedValue([])
    listServices.mockResolvedValue([{ id: 'svc-1', name: 'Corte', price: '40.00' }])
    scheduling.getPublicAvailability.mockResolvedValue({ slots: [] })
})

afterEach(() => {
    vi.clearAllMocks()
})

function renderAgenda(path = '/dashboard/agenda') {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <FeedbackProvider>
                <ProfileContext.Provider value={{ profile: { slug: 'barbearia-teste', name: 'Barbearia Teste' } }}>
                    <Agenda />
                </ProfileContext.Provider>
            </FeedbackProvider>
        </MemoryRouter>
    )
}

async function openDialog() {
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /novo agendamento/i }))
    })
    return screen.findByLabelText('Nome do cliente')
}

describe('Agenda – novo agendamento', () => {
    it('abre o formulário limpo a cada abertura', async () => {
        renderAgenda()
        const name = await openDialog()
        fireEvent.change(name, { target: { value: 'Carlos' } })
        expect(name.value).toBe('Carlos')

        fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
        const reopened = await openDialog()
        expect(reopened.value).toBe('')
    })

    it('preenche nome e telefone ao escolher um cliente já cadastrado', async () => {
        const { listCustomers } = await import('../../../services/customersApi.js')
        listCustomers.mockResolvedValue({ customers: [{ id: 'c1', name: 'Ana Souza', phone: '(85) 99999-1234' }], dueCount: 0 })
        renderAgenda()
        await openDialog()

        fireEvent.change(screen.getByLabelText('Nome do cliente'), { target: { value: 'Ana' } })
        fireEvent.click(await screen.findByRole('button', { name: 'Usar Ana Souza, (85) 99999-1234' }))

        expect(screen.getByLabelText('Nome do cliente').value).toBe('Ana Souza')
        expect(screen.getByLabelText('Telefone do cliente').value).toBe('(85) 99999-1234')
        expect(screen.queryByRole('button', { name: /Usar Ana Souza/ })).toBeNull()
    })

    it('fecha a modal e mostra sucesso depois de criar', async () => {
        scheduling.getPublicAvailability.mockResolvedValue({ slots: ['2099-01-01T13:00:00.000Z'] })
        scheduling.createPrivateAppointment.mockResolvedValue({})
        renderAgenda()
        await openDialog()

        fireEvent.change(screen.getByLabelText('Nome do cliente'), { target: { value: 'Carlos' } })
        fireEvent.change(screen.getByLabelText('Telefone do cliente'), { target: { value: '85 99999-0000' } })
        await act(async () => {
            fireEvent.change(screen.getByLabelText('Serviço'), { target: { value: 'svc-1' } })
        })
        const time = await screen.findByRole('option', { name: /10:00/ })
        fireEvent.change(screen.getByLabelText('Horário'), { target: { value: time.value } })

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Criar agendamento' }))
        })

        expect(scheduling.createPrivateAppointment).toHaveBeenCalledWith(expect.objectContaining({
            customerName: 'Carlos',
            serviceId: 'svc-1'
        }))
        expect(await screen.findByText('Agendamento criado com sucesso.')).toBeTruthy()
        expect(document.querySelector('dialog').open).toBe(false)
    })

    it('diz que o horário está bloqueado quando o servidor responde SLOT_BLOCKED', async () => {
        const message = 'Esse horário está bloqueado na sua agenda. Remova o bloqueio ou escolha outro horário.'
        scheduling.getPublicAvailability.mockResolvedValue({ slots: ['2099-01-01T13:00:00.000Z'] })
        scheduling.createPrivateAppointment.mockRejectedValue({ response: { status: 409, data: { error: message, code: 'SLOT_BLOCKED' } } })
        renderAgenda()
        await openDialog()

        fireEvent.change(screen.getByLabelText('Nome do cliente'), { target: { value: 'Carlos' } })
        fireEvent.change(screen.getByLabelText('Telefone do cliente'), { target: { value: '85 99999-0000' } })
        await act(async () => {
            fireEvent.change(screen.getByLabelText('Serviço'), { target: { value: 'svc-1' } })
        })
        const time = await screen.findByRole('option', { name: /10:00/ })
        fireEvent.change(screen.getByLabelText('Horário'), { target: { value: time.value } })
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Criar agendamento' }))
        })

        expect(await screen.findByText(message)).toBeTruthy()
        expect(screen.queryByText(/acabou de ser ocupado/)).toBeNull()
    })

    it('abre a modal direto quando vem do atalho do painel (?novo=1)', async () => {
        renderAgenda('/dashboard/agenda?novo=1')

        expect(await screen.findByLabelText('Nome do cliente')).toBeTruthy()
        expect(document.querySelector('dialog').open).toBe(true)
    })
})

describe('Agenda – visão semanal', () => {
    it('busca a semana inteira e agrupa os atendimentos por dia', async () => {
        const week = getWeekDays(fortalezaToday())
        scheduling.getAppointments.mockResolvedValue([
            { id: 'a1', customer_name: 'Ana', status: 'confirmed', starts_at: `${week[0]}T12:00:00.000Z`, ends_at: `${week[0]}T12:30:00.000Z` },
            { id: 'a2', customer_name: 'Bruno', status: 'cancelled', starts_at: `${week[2]}T18:00:00.000Z`, ends_at: `${week[2]}T18:30:00.000Z` }
        ])
        renderAgenda()
        await screen.findByText('Ana')

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Semana' }))
        })

        expect(scheduling.getAppointments.mock.calls.at(-1)).toEqual([
            getWeekRange(fortalezaToday()).from,
            getWeekRange(fortalezaToday()).to
        ])
        expect(await screen.findByText('Bruno')).toBeTruthy()
        expect(screen.getByText('Ana')).toBeTruthy()
        expect(screen.getAllByText('Livre')).toHaveLength(5)
    })
})

describe('Agenda – faltas', () => {
    const past = { id: 'p1', customer_name: 'Ana', status: 'confirmed', starts_at: '2020-01-10T13:00:00.000Z', ends_at: '2020-01-10T13:30:00.000Z' }
    const future = { id: 'f1', customer_name: 'Bia', status: 'confirmed', starts_at: '2999-01-10T13:00:00.000Z', ends_at: '2999-01-10T13:30:00.000Z' }

    it('marca falta só em horário que já começou, com confirmação, e permite desfazer', async () => {
        scheduling.getAppointments.mockResolvedValue([past, future])
        scheduling.updateAppointmentStatus
            .mockResolvedValueOnce({ ...past, status: 'no_show' })
            .mockResolvedValueOnce({ ...past, status: 'confirmed' })
        renderAgenda()

        const marks = await screen.findAllByRole('button', { name: 'Marcar falta' })
        expect(marks).toHaveLength(1)

        fireEvent.click(marks[0])
        const confirmDialog = await screen.findByRole('alertdialog', { name: 'Marcar falta de Ana?' })
        await act(async () => { fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Marcar falta' })) })

        expect(scheduling.updateAppointmentStatus).toHaveBeenCalledWith('p1', 'no_show')
        expect(await screen.findByText('Faltou')).toBeTruthy()

        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Desfazer falta' })) })
        expect(scheduling.updateAppointmentStatus).toHaveBeenLastCalledWith('p1', 'confirmed')
        expect(await screen.findByRole('button', { name: 'Marcar falta' })).toBeTruthy()
    })

    it('mostra o conflito quando o horário foi ocupado ao desfazer', async () => {
        scheduling.getAppointments.mockResolvedValue([{ ...past, status: 'no_show' }])
        scheduling.updateAppointmentStatus.mockRejectedValue({ response: { status: 409, data: { error: 'Esse horário já foi ocupado por outro agendamento.', code: 'SLOT_TAKEN' } } })
        renderAgenda()

        const undo = await screen.findByRole('button', { name: 'Desfazer falta' })
        await act(async () => { fireEvent.click(undo) })

        expect(screen.getByRole('status').textContent).toContain('já foi ocupado')
    })
})

describe('Agenda – cancelar agendamento', () => {
    const future = {
        id: 'f1', customer_name: 'Bia', customer_phone: '(84) 99999-1234', status: 'confirmed',
        service: { id: 'svc-1', name: 'Corte', price: '40.00', duration: 30 },
        starts_at: '2999-01-10T13:00:00.000Z', ends_at: '2999-01-10T13:30:00.000Z'
    }
    const past = { ...future, id: 'p1', customer_name: 'Ana', starts_at: '2020-01-10T13:00:00.000Z', ends_at: '2020-01-10T13:30:00.000Z' }

    it('cancela só agendamento futuro, com confirmação, e permite desfazer', async () => {
        scheduling.getAppointments.mockResolvedValue([past, future])
        scheduling.updateAppointmentStatus
            .mockResolvedValueOnce({ ...future, status: 'cancelled' })
            .mockResolvedValueOnce({ ...future, status: 'confirmed' })
        renderAgenda()

        const cancels = await screen.findAllByRole('button', { name: 'Cancelar agendamento de Bia' })
        expect(cancels).toHaveLength(1)
        expect(screen.queryByRole('button', { name: 'Cancelar agendamento de Ana' })).toBeNull()

        fireEvent.click(cancels[0])
        const confirmDialog = await screen.findByRole('dialog', { name: 'Cancelar o agendamento de Bia?' })
        fireEvent.click(within(confirmDialog).getByRole('checkbox', { name: 'Avisar Bia pelo WhatsApp' }))
        await act(async () => { fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Cancelar agendamento' })) })

        expect(scheduling.updateAppointmentStatus).toHaveBeenCalledWith('f1', 'cancelled')
        expect(await screen.findByText('Cancelado')).toBeTruthy()
        expect(screen.getByRole('status').textContent).toContain('Agendamento cancelado.')
        // Without the WhatsApp notice the dialog just closes.
        expect(screen.queryByRole('dialog')).toBeNull()

        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Desfazer cancelamento' })) })
        expect(scheduling.updateAppointmentStatus).toHaveBeenLastCalledWith('f1', 'confirmed')
        expect(await screen.findByRole('button', { name: 'Cancelar agendamento de Bia' })).toBeTruthy()
    })

    it('não cancela quando o dono desiste na confirmação', async () => {
        scheduling.getAppointments.mockResolvedValue([future])
        renderAgenda()

        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar agendamento de Bia' }))
        const confirmDialog = await screen.findByRole('dialog', { name: 'Cancelar o agendamento de Bia?' })
        await act(async () => { fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Voltar' })) })

        expect(scheduling.updateAppointmentStatus).not.toHaveBeenCalled()
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('depois de cancelar, abre o WhatsApp com a mensagem e o motivo para o cliente', async () => {
        scheduling.getAppointments.mockResolvedValue([future])
        scheduling.updateAppointmentStatus.mockResolvedValueOnce({ ...future, status: 'cancelled' })
        renderAgenda()

        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar agendamento de Bia' }))
        const confirmDialog = await screen.findByRole('dialog', { name: 'Cancelar o agendamento de Bia?' })
        expect(within(confirmDialog).getByRole('checkbox', { name: 'Avisar Bia pelo WhatsApp' }).checked).toBe(true)
        fireEvent.change(within(confirmDialog).getByLabelText('Motivo (opcional)'), { target: { value: 'Fiquei doente.' } })
        await act(async () => { fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Cancelar agendamento' })) })

        expect(scheduling.updateAppointmentStatus).toHaveBeenCalledWith('f1', 'cancelled')
        const done = await screen.findByRole('dialog', { name: 'Agendamento cancelado' })
        const link = within(done).getByRole('link', { name: 'Enviar no WhatsApp' })
        const url = new URL(link.getAttribute('href'))
        expect(url.origin + url.pathname).toBe('https://wa.me/5584999991234')
        const text = url.searchParams.get('text')
        expect(text).toContain('Olá, Bia! Infelizmente precisei cancelar seu horário na Barbearia Teste.')
        expect(text).toContain('Serviço: Corte')
        expect(text).toContain('Motivo: Fiquei doente.')
        expect(link.getAttribute('target')).toBe('_blank')
        expect(link.getAttribute('rel')).toBe('noopener noreferrer')

        // Keyboard lands on the next step, and no toast covers the dialog.
        expect(document.activeElement).toBe(link)
        expect(screen.queryByText('Agendamento cancelado.')).toBeNull()

        fireEvent.click(link)
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('não fecha o diálogo enquanto cancela, para não perder o aviso pelo WhatsApp', async () => {
        scheduling.getAppointments.mockResolvedValue([future])
        let finishCancel
        scheduling.updateAppointmentStatus.mockReturnValueOnce(new Promise((resolve) => { finishCancel = resolve }))
        renderAgenda()

        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar agendamento de Bia' }))
        const confirmDialog = await screen.findByRole('dialog', { name: 'Cancelar o agendamento de Bia?' })
        await act(async () => { fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Cancelar agendamento' })) })
        expect(within(confirmDialog).getByRole('button', { name: 'Cancelando...' })).toBeTruthy()

        fireEvent.keyDown(confirmDialog, { key: 'Escape' })
        fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Fechar' }))
        expect(screen.getByRole('dialog', { name: 'Cancelar o agendamento de Bia?' })).toBeTruthy()

        await act(async () => { finishCancel({ ...future, status: 'cancelled' }) })
        expect(await screen.findByRole('link', { name: 'Enviar no WhatsApp' })).toBeTruthy()
    })

    it('sem celular válido, cancela sem oferecer o WhatsApp', async () => {
        scheduling.getAppointments.mockResolvedValue([{ ...future, customer_phone: '1234' }])
        scheduling.updateAppointmentStatus.mockResolvedValueOnce({ ...future, customer_phone: '1234', status: 'cancelled' })
        renderAgenda()

        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar agendamento de Bia' }))
        const confirmDialog = await screen.findByRole('dialog', { name: 'Cancelar o agendamento de Bia?' })
        expect(within(confirmDialog).queryByRole('checkbox')).toBeNull()
        expect(within(confirmDialog).getByText(/não dá para avisar pelo WhatsApp/)).toBeTruthy()
        await act(async () => { fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Cancelar agendamento' })) })

        expect(await screen.findByText('Cancelado')).toBeTruthy()
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('mostra a mensagem do servidor quando o cancelamento é recusado', async () => {
        scheduling.getAppointments.mockResolvedValue([future])
        const message = 'Este agendamento tem pagamento registrado. Estorne o pagamento no Financeiro antes de cancelar.'
        scheduling.updateAppointmentStatus.mockRejectedValue({ response: { status: 409, data: { error: message, code: 'APPOINTMENT_HAS_PAYMENT' } } })
        renderAgenda()

        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar agendamento de Bia' }))
        const confirmDialog = await screen.findByRole('dialog', { name: 'Cancelar o agendamento de Bia?' })
        await act(async () => { fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Cancelar agendamento' })) })

        expect(screen.getByRole('status').textContent).toContain(message)
        expect(screen.getByText('Confirmado')).toBeTruthy()
        // The dialog stays open so the owner can go back; no WhatsApp for a failed cancel.
        expect(within(confirmDialog).getByRole('button', { name: 'Cancelar agendamento' }).disabled).toBe(false)
        expect(screen.queryByRole('link', { name: 'Enviar no WhatsApp' })).toBeNull()
    })

    it('remarca abrindo o novo agendamento já preenchido com o cliente', async () => {
        scheduling.getAppointments.mockResolvedValue([{ ...future, status: 'cancelled' }])
        renderAgenda()

        const reschedule = await screen.findByRole('button', { name: 'Remarcar Bia' })
        await act(async () => { fireEvent.click(reschedule) })

        expect((await screen.findByLabelText('Nome do cliente')).value).toBe('Bia')
        expect(screen.getByLabelText('Telefone do cliente').value).toBe('(84) 99999-1234')
        expect((await screen.findByLabelText('Serviço')).value).toBe('svc-1')
    })

    it('não oferece cancelar nem remarcar em cancelado que já passou', async () => {
        scheduling.getAppointments.mockResolvedValue([{ ...past, status: 'cancelled' }])
        renderAgenda()

        expect(await screen.findByText('Ana')).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Desfazer cancelamento' })).toBeNull()
        expect(screen.queryByRole('button', { name: /Remarcar/ })).toBeNull()
    })
})

describe('Agenda – enviar confirmação pelo WhatsApp', () => {
    const base = { status: 'confirmed', customer_phone: '(84) 99999-1234', service: { id: 'svc-1', name: 'Corte degradê', price: '35.00', duration: 30 } }
    const future = { ...base, id: 'f1', customer_name: 'Bia Lima', starts_at: '2999-01-10T13:00:00.000Z', ends_at: '2999-01-10T13:30:00.000Z' }
    const past = { ...base, id: 'p1', customer_name: 'Ana', starts_at: '2020-01-10T13:00:00.000Z', ends_at: '2020-01-10T13:30:00.000Z' }

    it('abre o WhatsApp do cliente com a confirmação e o link da agenda', async () => {
        scheduling.getAppointments.mockResolvedValue([future])
        renderAgenda()

        const link = await screen.findByRole('link', { name: /Enviar confirmação para Bia Lima/ })
        const href = new URL(link.getAttribute('href'))
        expect(href.origin + href.pathname).toBe('https://wa.me/5584999991234')
        expect(link.getAttribute('target')).toBe('_blank')

        const text = href.searchParams.get('text')
        expect(text).toContain('Olá, Bia! Seu horário na Barbearia Teste está confirmado.')
        expect(text).toContain('Serviço: Corte degradê')
        const calendar = new URL(text.slice(text.indexOf('https://calendar.google.com')))
        expect(calendar.searchParams.get('dates')).toBe('29990110T130000Z/29990110T133000Z')
    })

    it('não oferece o envio para horário passado, cancelado, com falta ou telefone inválido', async () => {
        scheduling.getAppointments.mockResolvedValue([
            past,
            { ...future, id: 'c1', customer_name: 'Caio', status: 'cancelled' },
            { ...future, id: 'n1', customer_name: 'Duda', status: 'no_show' },
            { ...future, id: 'i1', customer_name: 'Edu', customer_phone: '1234' }
        ])
        renderAgenda()

        expect(await screen.findByText('Edu')).toBeTruthy()
        expect(screen.queryByRole('link', { name: /Enviar confirmação/ })).toBeNull()
    })
})

describe('Agenda – agendamento novo pelo link', () => {
    it('recarrega sozinha quando o painel avisa de um agendamento novo', async () => {
        scheduling.getAppointments.mockResolvedValue([])
        renderAgenda()
        await act(async () => {})
        const calls = scheduling.getAppointments.mock.calls.length

        await act(async () => { window.dispatchEvent(new CustomEvent('naval:new-booking', { detail: [] })) })

        expect(scheduling.getAppointments.mock.calls.length).toBe(calls + 1)
    })

    it('tira o erro de uma falha anterior quando a recarga dá certo', async () => {
        const today = fortalezaToday()
        scheduling.getAppointments.mockRejectedValueOnce(new Error('offline'))
        renderAgenda()
        expect(await screen.findByRole('button', { name: 'Tentar novamente' })).toBeTruthy()

        scheduling.getAppointments.mockResolvedValue([
            { id: 'n1', customer_name: 'Ana', status: 'confirmed', starts_at: `${today}T23:00:00.000Z`, ends_at: `${today}T23:30:00.000Z` }
        ])
        await act(async () => { window.dispatchEvent(new CustomEvent('naval:new-booking', { detail: [] })) })

        expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull()
        expect(screen.getByRole('heading', { name: 'Ana' })).toBeTruthy()
    })
})
