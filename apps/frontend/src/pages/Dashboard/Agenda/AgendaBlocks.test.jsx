// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { ProfileContext } from '../../../contexts/profileContext.js'
import FeedbackProvider from '../../../components/ui/FeedbackProvider.jsx'
import { addDays, fortalezaToday } from '../../../utils/dashboard.js'
import { getDayRange, getWeekDays } from './agendaDateTime.js'

vi.mock('../../../services/schedulingApi.js', () => ({
    getAppointments: vi.fn(),
    createPrivateAppointment: vi.fn(),
    getPublicAvailability: vi.fn(),
    updateAppointmentStatus: vi.fn()
}))
vi.mock('../../../services/scheduleBlocksApi.js', () => ({
    listScheduleBlocks: vi.fn(),
    createScheduleBlock: vi.fn(),
    deleteScheduleBlock: vi.fn()
}))
vi.mock('../../../services/servicesApi.js', () => ({ listServices: vi.fn() }))
vi.mock('../../../services/customersApi.js', () => ({ listCustomers: vi.fn(async () => ({ customers: [], dueCount: 0 })) }))
vi.mock('../../../services/notificationApi.js', () => ({
    getNewBookings: vi.fn(),
    getNotificationSettings: vi.fn(),
    saveNotificationSettings: vi.fn()
}))

const scheduling = await import('../../../services/schedulingApi.js')
const blocksApi = await import('../../../services/scheduleBlocksApi.js')
const { default: Agenda } = await import('./index.jsx')

const today = fortalezaToday()
// 12:00–13:00 in Fortaleza (UTC-3).
const LUNCH = { id: 'b1', starts_at: `${today}T15:00:00.000Z`, ends_at: `${today}T16:00:00.000Z`, reason: 'Almoço' }

beforeEach(() => {
    scheduling.getAppointments.mockResolvedValue([])
    blocksApi.listScheduleBlocks.mockResolvedValue([])
})

afterEach(() => {
    vi.clearAllMocks()
})

function renderAgenda() {
    return render(
        <MemoryRouter initialEntries={['/dashboard/agenda']}>
            <FeedbackProvider>
                <ProfileContext.Provider value={{ profile: { slug: 'barbearia-teste', name: 'Barbearia Teste' } }}>
                    <Agenda />
                </ProfileContext.Provider>
            </FeedbackProvider>
        </MemoryRouter>
    )
}

async function openBlockDialog() {
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: 'Bloquear horário' })) })
    return screen.getByRole('dialog', { name: 'Bloquear horário' })
}

describe('Agenda – bloqueios', () => {
    it('mostra os bloqueios do dia com horário e motivo, no lugar de "dia livre"', async () => {
        blocksApi.listScheduleBlocks.mockResolvedValue([LUNCH])
        renderAgenda()

        const block = (await screen.findByText('Almoço')).closest('li')
        expect(within(block).getByText('Bloqueado')).toBeTruthy()
        expect(within(block).getByText('12:00 – 13:00')).toBeTruthy()
        expect(screen.queryByText('Dia livre por aqui')).toBeNull()
        const { from, to } = getDayRange(today)
        expect(blocksApi.listScheduleBlocks).toHaveBeenCalledWith(from, to)
    })

    it('bloqueia um intervalo do dia e recarrega a agenda', async () => {
        blocksApi.createScheduleBlock.mockResolvedValue(LUNCH)
        renderAgenda()
        const dialog = await openBlockDialog()

        fireEvent.change(within(dialog).getByLabelText('De'), { target: { value: '12:00' } })
        fireEvent.change(within(dialog).getByLabelText('Até'), { target: { value: '13:00' } })
        fireEvent.change(within(dialog).getByLabelText('Motivo (opcional)'), { target: { value: 'Almoço' } })
        blocksApi.listScheduleBlocks.mockResolvedValue([LUNCH])
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Bloquear' })) })

        expect(blocksApi.createScheduleBlock).toHaveBeenCalledWith({
            startsAt: `${today}T12:00:00-03:00`,
            endsAt: `${today}T13:00:00-03:00`,
            reason: 'Almoço'
        })
        expect(screen.queryByRole('dialog', { name: 'Bloquear horário' })).toBeNull()
        expect(screen.getByRole('status').textContent).toContain('Horário bloqueado.')
        expect(await screen.findByText('Almoço')).toBeTruthy()
    })

    it('bloqueia o dia inteiro', async () => {
        blocksApi.createScheduleBlock.mockResolvedValue({ ...LUNCH, reason: 'Folga' })
        renderAgenda()
        const dialog = await openBlockDialog()

        fireEvent.click(within(dialog).getByLabelText('Dia inteiro'))
        expect(within(dialog).queryByLabelText('De')).toBeNull()
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Bloquear' })) })

        expect(blocksApi.createScheduleBlock).toHaveBeenCalledWith({
            startsAt: `${today}T00:00:00-03:00`,
            endsAt: `${addDays(today, 1)}T00:00:00-03:00`,
            reason: null
        })
    })

    it('não envia quando o fim não é depois do início', async () => {
        renderAgenda()
        const dialog = await openBlockDialog()

        fireEvent.change(within(dialog).getByLabelText('De'), { target: { value: '14:00' } })
        fireEvent.change(within(dialog).getByLabelText('Até'), { target: { value: '13:00' } })
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Bloquear' })) })

        expect(within(dialog).getByText('O fim deve ser depois do início.')).toBeTruthy()
        expect(blocksApi.createScheduleBlock).not.toHaveBeenCalled()
    })

    it('bloqueia até a meia-noite, fechando o resto do dia', async () => {
        blocksApi.createScheduleBlock.mockResolvedValue(LUNCH)
        renderAgenda()
        const dialog = await openBlockDialog()

        fireEvent.change(within(dialog).getByLabelText('De'), { target: { value: '18:00' } })
        fireEvent.change(within(dialog).getByLabelText('Até'), { target: { value: '00:00' } })
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Bloquear' })) })

        expect(blocksApi.createScheduleBlock).toHaveBeenCalledWith({
            startsAt: `${today}T18:00:00-03:00`,
            endsAt: `${addDays(today, 1)}T00:00:00-03:00`,
            reason: null
        })
    })

    it('mostra os atendimentos mesmo quando os bloqueios não carregam', async () => {
        scheduling.getAppointments.mockResolvedValue([{
            id: 'a1', customer_name: 'Carlos', customer_phone: '(85) 99999-0000', status: 'confirmed',
            starts_at: `${today}T18:00:00.000Z`, ends_at: `${today}T18:30:00.000Z`, service: { name: 'Corte' }
        }])
        blocksApi.listScheduleBlocks.mockRejectedValue({ response: { status: 500, data: { code: 'SCHEDULE_BLOCK_FAILED' } } })
        renderAgenda()

        expect(await screen.findByText('Carlos')).toBeTruthy()
        expect(screen.getByText(/Não foi possível carregar os bloqueios de horário/)).toBeTruthy()
        expect(screen.queryByText('Não foi possível carregar a agenda.')).toBeNull()
    })

    it('mostra a recusa do servidor quando já tem cliente no intervalo', async () => {
        const message = 'Já tem cliente marcado nesse intervalo. Cancele ou remarque o horário antes de bloquear.'
        blocksApi.createScheduleBlock.mockRejectedValue({ response: { status: 409, data: { error: message, code: 'BLOCK_CONFLICT' } } })
        renderAgenda()
        const dialog = await openBlockDialog()

        fireEvent.change(within(dialog).getByLabelText('De'), { target: { value: '12:00' } })
        fireEvent.change(within(dialog).getByLabelText('Até'), { target: { value: '13:00' } })
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Bloquear' })) })

        expect(within(dialog).getByRole('alert').textContent).toBe(message)
    })

    it('remove o bloqueio depois de confirmar', async () => {
        blocksApi.listScheduleBlocks.mockResolvedValue([LUNCH])
        blocksApi.deleteScheduleBlock.mockResolvedValue()
        renderAgenda()

        fireEvent.click(await screen.findByRole('button', { name: 'Remover bloqueio das 12:00' }))
        const confirmDialog = await screen.findByRole('alertdialog', { name: 'Remover este bloqueio?' })
        await act(async () => { fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Remover bloqueio' })) })

        expect(blocksApi.deleteScheduleBlock).toHaveBeenCalledWith('b1')
        expect(screen.queryByText('Almoço')).toBeNull()
        expect(screen.getByRole('status').textContent).toContain('Bloqueio removido.')
    })

    it('mostra o bloqueio na visão semanal', async () => {
        blocksApi.listScheduleBlocks.mockResolvedValue([LUNCH])
        renderAgenda()
        await screen.findByText('Almoço')

        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Semana' })) })

        const days = getWeekDays(today)
        expect(await screen.findByText('Bloqueado 12:00')).toBeTruthy()
        expect(screen.getAllByText('Livre')).toHaveLength(days.length - 1)
    })
})
