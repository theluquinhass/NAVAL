// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../services/schedulingApi.js', () => ({ getAppointments: vi.fn() }))

const schedulingApi = await import('../../services/schedulingApi.js')
const { default: TomorrowReminders } = await import('./TomorrowReminders.jsx')

const TOMORROW_10H = '2026-12-15T13:00:00.000Z'
const ANA = { id: 'a1', customer_name: 'Ana Souza', customer_phone: '85 99999-1234', starts_at: TOMORROW_10H, ends_at: '2026-12-15T13:30:00.000Z', status: 'confirmed', service: { name: 'Corte' } }
const BRUNO = { ...ANA, id: 'a2', customer_name: 'Bruno', starts_at: '2026-12-15T12:00:00.000Z' }
const CANCELLED = { ...ANA, id: 'a3', customer_name: 'Carla', status: 'cancelled' }
const NO_PHONE = { ...ANA, id: 'a4', customer_name: 'Davi', customer_phone: '123', starts_at: '2026-12-15T15:00:00.000Z' }

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-14T15:00:00.000Z'))
    window.localStorage.clear()
})

afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
})

describe('Lembretes de amanhã', () => {
    it('busca o dia seguinte de Fortaleza e lista só os confirmados, por horário', async () => {
        schedulingApi.getAppointments.mockResolvedValue([ANA, CANCELLED, BRUNO])
        render(<TomorrowReminders barbershop="Barbearia do Tiago" />)

        const items = await screen.findAllByRole('listitem')
        expect(items).toHaveLength(2)
        expect(within(items[0]).getByText('Bruno')).toBeTruthy()
        expect(within(items[1]).getByText('Ana Souza')).toBeTruthy()
        expect(schedulingApi.getAppointments).toHaveBeenCalledWith('2026-12-15T00:00:00-03:00', '2026-12-16T00:00:00-03:00')
    })

    it('abre o WhatsApp do cliente com o lembrete pronto', async () => {
        schedulingApi.getAppointments.mockResolvedValue([ANA])
        render(<TomorrowReminders barbershop="Barbearia do Tiago" />)

        const link = await screen.findByRole('link', { name: 'Lembrar Ana Souza pelo WhatsApp' })
        const url = new URL(link.getAttribute('href'))
        expect(url.origin + url.pathname).toBe('https://wa.me/5585999991234')
        expect(url.searchParams.get('text')).toContain('Passando para lembrar do seu horário na Barbearia do Tiago.')
        expect(link.getAttribute('target')).toBe('_blank')
    })

    it('marca como lembrado depois do toque e lembra disso ao recarregar', async () => {
        schedulingApi.getAppointments.mockResolvedValue([ANA])
        const { unmount } = render(<TomorrowReminders barbershop="Barbearia do Tiago" />)

        fireEvent.click(await screen.findByRole('link', { name: 'Lembrar Ana Souza pelo WhatsApp' }))
        expect(screen.getByText('Lembrado')).toBeTruthy()
        expect(screen.getByText('1 de 1 lembrado(s)')).toBeTruthy()

        unmount()
        render(<TomorrowReminders barbershop="Barbearia do Tiago" />)
        expect(await screen.findByText('Lembrado')).toBeTruthy()
        expect(screen.getByRole('link', { name: 'Lembrar Ana Souza pelo WhatsApp de novo' })).toBeTruthy()
    })

    it('avisa quando o telefone não serve para WhatsApp', async () => {
        schedulingApi.getAppointments.mockResolvedValue([NO_PHONE])
        render(<TomorrowReminders barbershop="Barbearia do Tiago" />)

        expect(await screen.findByText('Telefone sem WhatsApp válido')).toBeTruthy()
        expect(screen.queryByRole('link')).toBeNull()
    })

    it('mostra que não há ninguém amanhã', async () => {
        schedulingApi.getAppointments.mockResolvedValue([CANCELLED])
        render(<TomorrowReminders barbershop="Barbearia do Tiago" />)

        expect(await screen.findByText('Ninguém marcado para amanhã.')).toBeTruthy()
    })

    it('mostra erro e tenta de novo', async () => {
        schedulingApi.getAppointments.mockRejectedValueOnce({}).mockResolvedValue([ANA])
        render(<TomorrowReminders barbershop="Barbearia do Tiago" />)

        expect(await screen.findByText('Não foi possível carregar os clientes de amanhã.')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
        expect(await screen.findByText('Ana Souza')).toBeTruthy()
    })
})
