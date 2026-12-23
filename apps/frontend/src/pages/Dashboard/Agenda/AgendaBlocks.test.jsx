// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { ProfileContext } from '../../../contexts/profileContext.js'
import FeedbackProvider from '../../../components/ui/FeedbackProvider.jsx'
import { fortalezaToday } from '../../../utils/dashboard.js'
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

describe('Agenda – bloqueios', () => {
    it('não oferece bloquear horário na agenda (fica em Bloqueios)', async () => {
        renderAgenda()
        expect(await screen.findByRole('button', { name: 'Novo agendamento' })).toBeTruthy()
        expect(screen.queryByRole('button', { name: 'Bloquear horário' })).toBeNull()
    })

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
