// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../hooks/useAuth.js', () => ({ useAuth: () => ({ loading: false }) }))
vi.mock('../../hooks/useProfile.js', () => ({ useProfile: () => ({ name: 'Barbearia Teste', slug: 'teste' }) }))
vi.mock('../../services/notificationApi.js', () => ({ getNewBookings: vi.fn(), getNotificationSettings: vi.fn() }))
vi.mock('../../services/dashboardApi.js', () => ({ getDashboardOverview: vi.fn() }))
vi.mock('../../components/ShareBookingLink.jsx', () => ({ default: () => null }))
vi.mock('./OnboardingChecklist.jsx', () => ({ default: () => null }))
vi.mock('./TomorrowReminders.jsx', () => ({ default: () => null }))
vi.mock('./DueCustomersHint.jsx', () => ({ default: () => null }))

const { NEW_BOOKING_EVENT } = await import('../../hooks/useBookingNotifications.js')
const { getDashboardOverview } = await import('../../services/dashboardApi.js')
const { default: Dashboard } = await import('./index.jsx')

const LOADING_TEXT = 'Carregando o movimento de hoje...'

function booking(id, customerName, startsAt) {
    return { id, customer_name: customerName, starts_at: startsAt, status: 'confirmed', service: { name: 'Corte' } }
}

const ANA = booking('a1', 'Ana', '2026-12-28T17:00:00.000Z')
const BRUNO = booking('a2', 'Bruno', '2026-12-28T18:00:00.000Z')

function overview(...appointments) {
    return { appointments, financeSummary: { revenue: '0.00' } }
}

function deferred() {
    let resolve
    const promise = new Promise((resolvePromise) => { resolve = resolvePromise })
    return { promise, resolve }
}

function announceNewBooking() {
    act(() => { window.dispatchEvent(new CustomEvent(NEW_BOOKING_EVENT, { detail: [] })) })
}

function renderDashboard() {
    return render(<MemoryRouter><Dashboard /></MemoryRouter>)
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime('2026-12-28T13:00:00.000Z')
})

afterEach(() => {
    vi.useRealTimers()
    vi.resetAllMocks()
})

describe('Início – agendamento novo', () => {
    it('atualiza os números e a lista sem trocar a tela por "Carregando"', async () => {
        const reload = deferred()
        getDashboardOverview.mockResolvedValueOnce(overview(ANA)).mockReturnValueOnce(reload.promise)
        renderDashboard()
        expect(await screen.findByText('Ana')).toBeTruthy()

        announceNewBooking()
        expect(getDashboardOverview).toHaveBeenCalledTimes(2)
        expect(screen.queryByText(LOADING_TEXT)).toBeNull()
        expect(screen.getByText('Ana')).toBeTruthy()

        await act(async () => { reload.resolve(overview(ANA, BRUNO)) })
        expect(screen.getByText('Bruno')).toBeTruthy()
        expect(screen.getByText('Agendamentos hoje').nextElementSibling.textContent).toBe('2')
    })

    it('mostra só a resposta mais nova quando o aviso chega durante o primeiro carregamento', async () => {
        const first = deferred()
        getDashboardOverview.mockReturnValueOnce(first.promise).mockResolvedValueOnce(overview(ANA, BRUNO))
        renderDashboard()

        announceNewBooking()
        expect(await screen.findByText('Bruno')).toBeTruthy()

        await act(async () => { first.resolve(overview(ANA)) })
        expect(screen.getByText('Bruno')).toBeTruthy()
    })

    it('oferece tentar de novo se a atualização falhar', async () => {
        getDashboardOverview
            .mockResolvedValueOnce(overview(ANA))
            .mockRejectedValueOnce({ response: { status: 500 } })
            .mockResolvedValueOnce(overview(ANA, BRUNO))
        renderDashboard()
        await screen.findByText('Ana')

        announceNewBooking()
        fireEvent.click(await screen.findByRole('button', { name: 'Tentar novamente' }))

        expect(await screen.findByText('Bruno')).toBeTruthy()
        expect(screen.queryByRole('alert')).toBeNull()
    })

    it('para de escutar o aviso ao sair da página', async () => {
        getDashboardOverview.mockResolvedValue(overview(ANA))
        const { unmount } = renderDashboard()
        await screen.findByText('Ana')
        unmount()

        announceNewBooking()
        expect(getDashboardOverview).toHaveBeenCalledTimes(1)
    })
})
