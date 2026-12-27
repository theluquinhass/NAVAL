// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { fortalezaToday } from '../../../utils/dashboard.js'

vi.mock('../../../services/scheduleBlocksApi.js', () => ({
    createScheduleBlock: vi.fn()
}))

vi.mock('../../../services/servicesApi.js', () => ({
    listServices: vi.fn()
}))

vi.mock('../../../services/schedulingApi.js', () => ({
    createPrivateAppointment: vi.fn(),
    getPublicAvailability: vi.fn()
}))

vi.mock('../../../services/customersApi.js', () => ({
    listCustomers: vi.fn().mockResolvedValue({ customers: [], total: 0 })
}))

const servicesApi = await import('../../../services/servicesApi.js')
const { default: BlockDialog } = await import('./BlockDialog.jsx')
const { default: AppointmentDialog } = await import('./AppointmentDialog.jsx')

const today = fortalezaToday()

// Clicks on parts of the calendar that are not buttons.
const NON_BUTTON_TARGETS = [
    ['o nome do mês', (calendar) => within(calendar).getByRole('heading')],
    ['um dia da semana', (calendar) => within(calendar).getByText('Seg')],
    ['o rodapé', (calendar) => within(calendar).getByText('Formato: dia/mês/ano')]
]

beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
    HTMLDialogElement.prototype.close = function close() { this.open = false }
})

afterEach(() => {
    vi.clearAllMocks()
})

function openCalendar(trigger) {
    fireEvent.click(trigger)
    return screen.getByRole('dialog', { name: /^Calendário:/ })
}

describe('calendário dentro dos formulários da agenda', () => {
    it.each(NON_BUTTON_TARGETS)('no bloqueio, clicar n%s não fecha o calendário', (_, getTarget) => {
        render(<BlockDialog initialDate={today} today={today} onClose={vi.fn()} onCreated={vi.fn()} />)
        const form = screen.getByRole('dialog', { name: 'Bloquear horário' })
        fireEvent.click(within(form).getByLabelText('Dia inteiro'))

        const calendar = openCalendar(within(form).getByRole('button', { name: /^Dia do bloqueio/ }))
        fireEvent.click(getTarget(calendar))

        expect(screen.queryByRole('dialog', { name: /^Calendário:/ })).not.toBeNull()
    })

    it.each(NON_BUTTON_TARGETS)('em vários dias, clicar n%s não fecha o calendário', (_, getTarget) => {
        render(<BlockDialog initialDate={today} today={today} onClose={vi.fn()} onCreated={vi.fn()} />)
        const form = screen.getByRole('dialog', { name: 'Bloquear horário' })
        fireEvent.click(within(form).getByLabelText('Vários dias'))

        const calendar = openCalendar(within(form).getByRole('button', { name: /^Último dia do bloqueio/ }))
        fireEvent.click(getTarget(calendar))

        expect(screen.queryByRole('dialog', { name: /^Calendário:/ })).not.toBeNull()
    })

    it.each(NON_BUTTON_TARGETS)('no novo agendamento, clicar n%s não fecha o calendário', async (_, getTarget) => {
        servicesApi.listServices.mockResolvedValue([{ id: 's1', name: 'Corte', price: '35.00', duration_minutes: 30 }])
        await act(async () => {
            render(<AppointmentDialog open initialDate={today} today={today} profileSlug="barbearia" onClose={vi.fn()} onCreated={vi.fn()} />)
        })

        const calendar = openCalendar(screen.getByRole('button', { name: /^Data do agendamento/ }))
        fireEvent.click(getTarget(calendar))

        expect(screen.queryByRole('dialog', { name: /^Calendário:/ })).not.toBeNull()
    })
})
