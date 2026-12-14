// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FeedbackProvider from '../components/ui/FeedbackProvider.jsx'

vi.mock('../services/notificationApi.js', () => ({
    getNewBookings: vi.fn(),
    getNotificationSettings: vi.fn()
}))
vi.mock('../utils/notificationSound.js', () => ({ playNotificationSound: vi.fn() }))

const api = await import('../services/notificationApi.js')
const { playNotificationSound } = await import('../utils/notificationSound.js')
const { BOOKING_POLL_INTERVAL_MS, NEW_BOOKING_EVENT, useBookingNotifications } = await import('./useBookingNotifications.js')

let hook
function Probe() {
    hook = useBookingNotifications()
    return <p>novos: {hook.unseen}</p>
}

const BOOKING = { id: 'b1', customerName: 'João', serviceName: 'Corte', startsAt: '2026-12-05T17:00:00.000Z' }

async function flush() {
    await act(async () => { await Promise.resolve() })
}

async function tick() {
    await act(async () => { await vi.advanceTimersByTimeAsync(BOOKING_POLL_INTERVAL_MS) })
}

beforeEach(() => {
    vi.useFakeTimers()
    api.getNotificationSettings.mockResolvedValue({ email: true, sound: true })
    api.getNewBookings
        .mockResolvedValueOnce({ bookings: [], now: '2026-12-04T12:00:00.000Z' })
        .mockResolvedValue({ bookings: [], now: '2026-12-04T12:00:30.000Z' })
})

afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
})

describe('avisos de agendamento novo', () => {
    it('começa pelo horário do servidor e avisa só agendamentos novos, sem repetir', async () => {
        const listener = vi.fn()
        window.addEventListener(NEW_BOOKING_EVENT, listener)
        render(<FeedbackProvider><Probe /></FeedbackProvider>)
        await flush()
        expect(api.getNewBookings).toHaveBeenCalledWith(null)

        api.getNewBookings.mockResolvedValueOnce({ bookings: [BOOKING], now: '2026-12-04T12:00:30.000Z' })
        await tick()
        expect(api.getNewBookings).toHaveBeenLastCalledWith('2026-12-04T12:00:00.000Z')
        expect(screen.getByText('novos: 1')).toBeTruthy()
        expect(screen.getByRole('status').textContent).toContain('Novo agendamento: João · Corte · sáb., 05/12 às 14:00')
        expect(playNotificationSound).toHaveBeenCalledTimes(1)
        expect(listener).toHaveBeenCalledTimes(1)

        // The overlap window returns the same booking again: it is not repeated.
        api.getNewBookings.mockResolvedValueOnce({ bookings: [BOOKING], now: '2026-12-04T12:01:00.000Z' })
        await tick()
        expect(screen.getByText('novos: 1')).toBeTruthy()
        expect(playNotificationSound).toHaveBeenCalledTimes(1)

        act(() => hook.clearUnseen())
        expect(screen.getByText('novos: 0')).toBeTruthy()
        window.removeEventListener(NEW_BOOKING_EVENT, listener)
    })

    it('não toca som quando o dono desligou', async () => {
        api.getNotificationSettings.mockResolvedValue({ email: true, sound: false })
        render(<FeedbackProvider><Probe /></FeedbackProvider>)
        await flush()

        api.getNewBookings.mockResolvedValueOnce({ bookings: [BOOKING], now: '2026-12-04T12:00:30.000Z' })
        await tick()
        expect(screen.getByText('novos: 1')).toBeTruthy()
        expect(playNotificationSound).not.toHaveBeenCalled()
    })

    it('lista cortada pelo servidor: busca o resto na hora, a partir do último agendamento', async () => {
        render(<FeedbackProvider><Probe /></FeedbackProvider>)
        await flush()
        const firstPage = Array.from({ length: 20 }, (_, index) => ({ ...BOOKING, id: `p1-${index}` }))
        const rest = [{ ...BOOKING, id: 'p2-0' }, { ...BOOKING, id: 'p2-1' }]
        api.getNewBookings
            .mockResolvedValueOnce({ bookings: firstPage, now: '2026-12-04T11:00:00.000Z', hasMore: true })
            .mockResolvedValueOnce({ bookings: rest, now: '2026-12-04T12:00:30.000Z', hasMore: false })

        await tick()
        await flush()

        expect(api.getNewBookings).toHaveBeenLastCalledWith('2026-12-04T11:00:00.000Z')
        expect(screen.getByText('novos: 22')).toBeTruthy()
    })

    it('voltar para a aba durante uma consulta não cria uma segunda checagem paralela', async () => {
        render(<FeedbackProvider><Probe /></FeedbackProvider>)
        await flush()
        let release
        api.getNewBookings.mockImplementationOnce(() => new Promise((resolve) => { release = resolve }))
        await act(async () => { await vi.advanceTimersByTimeAsync(BOOKING_POLL_INTERVAL_MS) })
        const callsDuringRequest = api.getNewBookings.mock.calls.length

        // Tab hidden and shown again while the request is still running.
        act(() => { document.dispatchEvent(new Event('visibilitychange')) })
        expect(api.getNewBookings.mock.calls.length).toBe(callsDuringRequest)

        await act(async () => { release({ bookings: [], now: '2026-12-04T12:01:00.000Z' }) })
        await tick()
        // Only one chain: one more request per interval.
        expect(api.getNewBookings.mock.calls.length).toBe(callsDuringRequest + 1)
    })

    it('segue tentando quando uma consulta falha', async () => {
        render(<FeedbackProvider><Probe /></FeedbackProvider>)
        await flush()
        api.getNewBookings.mockRejectedValueOnce(new Error('offline'))
        await tick()
        api.getNewBookings.mockResolvedValueOnce({ bookings: [BOOKING], now: '2026-12-04T12:01:00.000Z' })
        await tick()
        expect(screen.getByText('novos: 1')).toBeTruthy()
    })
})
