// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../services/schedulingApi.js', () => ({
    getPublicAvailability: vi.fn(),
    createAppointment: vi.fn()
}))

const { getPublicAvailability, createAppointment } = await import('../../services/schedulingApi.js')
const { default: Booking } = await import('./index.jsx')

const SERVICE = {
    id: '8d8c9f3a-59f0-4d8c-9f0a-112233445566',
    name: 'Corte degradê',
    price: '35.00',
    duration: 30
}

function renderBooking() {
    return render(
        <MemoryRouter initialEntries={['/book/tiago-barber']}>
            <Routes>
                <Route path="/book/:slug" element={<Booking />} />
            </Routes>
        </MemoryRouter>
    )
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('Booking page', () => {
    it('barbearia bloqueada mostra aviso e não deixa agendar', async () => {
        getPublicAvailability.mockResolvedValue({
            barbershop: { name: 'Barbearia do Tiago' },
            bookingEnabled: false,
            services: [],
            slots: []
        })

        renderBooking()

        expect(await screen.findByRole('heading', { name: 'Agendamento online indisponível' })).toBeTruthy()
        expect(screen.getByText(/Barbearia do Tiago não está recebendo agendamentos pelo site/)).toBeTruthy()
        expect(screen.queryByRole('radio')).toBeNull()
        expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull()
    })

    it('mostra cor, mensagem e fotos da barbearia; foto que falha some sem quebrar a página', async () => {
        getPublicAvailability.mockResolvedValue({
            barbershop: { name: 'Barbearia do Tiago' },
            services: [SERVICE],
            slots: [],
            page: { accent: 'blue', welcomeMessage: 'Café por nossa conta!', coverPath: '/booking/tiago/images/cover?v=1', logoPath: '/booking/tiago/images/logo?v=1' }
        })
        const { container } = renderBooking()

        expect(await screen.findByText('Café por nossa conta!')).toBeTruthy()
        expect(screen.getByRole('main').dataset.accent).toBe('blue')
        const cover = container.querySelector('.booking__cover')
        expect(cover.getAttribute('src')).toBe('/api/booking/tiago/images/cover?v=1')
        expect(container.querySelector('.booking__mark')).toBeNull()

        fireEvent.error(cover)
        fireEvent.error(container.querySelector('.booking__logo'))
        expect(container.querySelector('img')).toBeNull()
        expect(container.querySelector('.booking__mark')).toBeTruthy()
    })

    it('sem personalização mantém a página padrão do NAVAL', async () => {
        getPublicAvailability.mockResolvedValue({ barbershop: { name: 'Barbearia do Tiago' }, services: [SERVICE], slots: [], page: null })
        const { container } = renderBooking()

        expect(await screen.findByRole('heading', { level: 1, name: 'Barbearia do Tiago' })).toBeTruthy()
        expect(screen.getByText(/Leva menos de um minuto/)).toBeTruthy()
        expect(screen.getByRole('main').hasAttribute('data-accent')).toBe(false)
        expect(container.querySelector('img')).toBeNull()
    })

    it('limita nome e telefone ao que o servidor aceita', async () => {
        getPublicAvailability.mockResolvedValue({ barbershop: { name: 'Barbearia do Tiago' }, services: [SERVICE], slots: [] })
        renderBooking()

        await screen.findByRole('radio', { name: /Corte degradê/ })
        expect(screen.getByLabelText('Seu nome').maxLength).toBe(100)
        expect(screen.getByLabelText('Telefone (WhatsApp)').maxLength).toBe(25)
    })

    it('loads the service catalog on first render without a serviceId', async () => {
        getPublicAvailability.mockResolvedValue({
            barbershop: { name: 'Barbearia do Tiago' },
            services: [SERVICE],
            slots: []
        })

        renderBooking()

        expect(screen.getByText('Buscando horários...')).toBeTruthy()
        expect(await screen.findByRole('radio', { name: /Corte degradê/ })).toBeTruthy()
        expect(getPublicAvailability).toHaveBeenCalledTimes(1)
        expect(getPublicAvailability.mock.calls[0][0]).toBe('tiago-barber')
        expect(getPublicAvailability.mock.calls[0][2]).toBe('')
        expect(screen.queryByRole('alert')).toBeNull()
        expect(screen.getByText('Escolha um serviço para ver os horários.')).toBeTruthy()
    })

    it('books a slot end to end: service, time, customer data and confirmation', async () => {
        const slot = '2026-12-01T13:30:00.000Z'
        getPublicAvailability.mockImplementation(async (_slug, _date, serviceId) => ({
            barbershop: { name: 'Barbearia do Tiago' },
            services: [SERVICE],
            slots: serviceId ? [slot] : []
        }))
        createAppointment.mockResolvedValue({ id: 'appointment-1' })

        renderBooking()

        fireEvent.click(await screen.findByRole('radio', { name: /Corte degradê/ }))
        fireEvent.click(await screen.findByRole('button', { name: '10:30' }))
        fireEvent.change(screen.getByLabelText('Seu nome'), { target: { value: 'Ana Souza' } })
        fireEvent.change(screen.getByLabelText('Telefone (WhatsApp)'), { target: { value: '(84) 99999-1234' } })
        const honeypot = document.querySelector('input[name="website"]')
        expect(honeypot.tabIndex).toBe(-1)
        expect(honeypot.closest('[aria-hidden="true"]')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar agendamento' }))

        expect(await screen.findByRole('heading', { name: 'Agendamento confirmado!' })).toBeTruthy()
        expect(createAppointment).toHaveBeenCalledWith('tiago-barber', {
            customerName: 'Ana Souza',
            customerPhone: '(84) 99999-1234',
            serviceId: SERVICE.id,
            startsAt: slot,
            // Honeypot: invisible to people, always sent empty by them.
            website: ''
        })
    })

    it('o calendário não passa do horizonte de 90 dias aceito pela API', async () => {
        getPublicAvailability.mockResolvedValue({
            barbershop: { name: 'Barbearia do Tiago' },
            services: [SERVICE],
            slots: []
        })

        renderBooking()

        fireEvent.click(await screen.findByRole('radio', { name: /Corte degradê/ }))
        fireEvent.click(await screen.findByRole('button', { name: /Data do agendamento/ }))
        const nextMonth = screen.getByRole('button', { name: 'Próximo mês' })
        // 90 dias cabem em no máximo 4 meses de calendário a partir de hoje.
        for (let click = 0; click < 4 && !nextMonth.disabled; click += 1) fireEvent.click(nextMonth)
        expect(nextMonth.disabled).toBe(true)
    })

    it('pede o DDD antes de enviar quando o telefone vem sem ele', async () => {
        const slot = '2026-12-01T13:30:00.000Z'
        getPublicAvailability.mockImplementation(async (_slug, _date, serviceId) => ({
            barbershop: { name: 'Barbearia do Tiago' },
            services: [SERVICE],
            slots: serviceId ? [slot] : []
        }))
        renderBooking()

        fireEvent.click(await screen.findByRole('radio', { name: /Corte degradê/ }))
        fireEvent.click(await screen.findByRole('button', { name: '10:30' }))
        fireEvent.change(screen.getByLabelText('Seu nome'), { target: { value: 'Ana Souza' } })
        fireEvent.change(screen.getByLabelText('Telefone (WhatsApp)'), { target: { value: '99999-1234' } })
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar agendamento' }))

        expect((await screen.findByRole('alert')).textContent).toContain('Informe o telefone com DDD. Ex.: (11) 98765-4321.')
        expect(screen.getByLabelText('Telefone (WhatsApp)').getAttribute('aria-invalid')).toBe('true')
        expect(createAppointment).not.toHaveBeenCalled()
        expect(screen.getByText('Com DDD. A barbearia usa para falar com você sobre o horário.')).toBeTruthy()
    })

    it('avisa no formulário quem cuida dos dados e como parar os avisos', async () => {
        getPublicAvailability.mockResolvedValue({
            barbershop: { name: 'Barbearia do Tiago' },
            services: [{ id: 'service-1', name: 'Corte degradê', duration: 30, price: '35.00' }],
            slots: []
        })
        renderBooking()

        const notice = (await screen.findByRole('link', { name: 'Saiba como seus dados são usados' }))
        expect(notice.getAttribute('href')).toBe('/privacidade/agendamento')
        expect(notice.closest('p').textContent).toContain('Seus dados vão para Barbearia do Tiago, que usa o NAVAL')
        expect(notice.closest('p').textContent).toContain('responder para não receber mais')
    })

    it('oferece adicionar o horário confirmado ao calendário do celular', async () => {
        const slot = '2026-12-01T13:30:00.000Z'
        getPublicAvailability.mockImplementation(async (_slug, _date, serviceId) => ({
            barbershop: { name: 'Barbearia do Tiago' },
            services: [SERVICE],
            slots: serviceId ? [slot] : []
        }))
        createAppointment.mockResolvedValue({ id: 'appointment-1' })

        renderBooking()

        fireEvent.click(await screen.findByRole('radio', { name: /Corte degradê/ }))
        fireEvent.click(await screen.findByRole('button', { name: '10:30' }))
        fireEvent.change(screen.getByLabelText('Seu nome'), { target: { value: 'Ana Souza' } })
        fireEvent.change(screen.getByLabelText('Telefone (WhatsApp)'), { target: { value: '(84) 99999-1234' } })
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar agendamento' }))

        const icsLink = await screen.findByRole('link', { name: /Adicionar ao calendário/ })
        expect(icsLink.getAttribute('download')).toBe('agendamento.ics')
        const ics = decodeURIComponent(icsLink.getAttribute('href').split(',')[1])
        expect(ics).toContain('\r\nUID:appointment-1@naval\r\n')
        expect(ics).toContain('\r\nDTSTART:20261201T133000Z\r\n')
        // 30-minute service.
        expect(ics).toContain('\r\nDTEND:20261201T140000Z\r\n')
        expect(ics).toContain('\r\nTRIGGER:-PT60M\r\n')

        const google = new URL(screen.getByRole('link', { name: /Google Agenda/ }).getAttribute('href'))
        expect(google.hostname).toBe('calendar.google.com')
        expect(google.searchParams.get('dates')).toBe('20261201T133000Z/20261201T140000Z')
        expect(google.searchParams.get('text')).toBe('Corte degradê – Barbearia do Tiago')
    })

    it('asks for another time when the slot was taken in the meantime', async () => {
        const slot = '2026-12-01T13:30:00.000Z'
        getPublicAvailability.mockImplementation(async (_slug, _date, serviceId) => ({
            barbershop: { name: 'Barbearia do Tiago' },
            services: [SERVICE],
            slots: serviceId ? [slot] : []
        }))
        createAppointment.mockRejectedValue({ response: { status: 409, data: { error: 'x' } } })

        renderBooking()

        fireEvent.click(await screen.findByRole('radio', { name: /Corte degradê/ }))
        fireEvent.click(await screen.findByRole('button', { name: '10:30' }))
        fireEvent.change(screen.getByLabelText('Seu nome'), { target: { value: 'Ana Souza' } })
        fireEvent.change(screen.getByLabelText('Telefone (WhatsApp)'), { target: { value: '(84) 99999-1234' } })
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar agendamento' }))

        expect((await screen.findByRole('alert')).textContent).toContain('Escolha outro horário')
        expect(screen.getByRole('button', { name: 'Confirmar agendamento' }).disabled).toBe(true)
    })

    it('keeps the taken-slot warning after the slots reload', async () => {
        const slot = '2026-12-01T13:30:00.000Z'
        getPublicAvailability.mockImplementation(async (_slug, _date, serviceId) => ({
            barbershop: { name: 'Barbearia do Tiago' },
            services: [SERVICE],
            slots: serviceId ? [slot] : []
        }))
        createAppointment.mockRejectedValue({ response: { status: 409, data: { error: 'x' } } })

        renderBooking()

        fireEvent.click(await screen.findByRole('radio', { name: /Corte degradê/ }))
        fireEvent.click(await screen.findByRole('button', { name: '10:30' }))
        fireEvent.change(screen.getByLabelText('Seu nome'), { target: { value: 'Ana Souza' } })
        fireEvent.change(screen.getByLabelText('Telefone (WhatsApp)'), { target: { value: '(84) 99999-1234' } })
        const callsBeforeSubmit = getPublicAvailability.mock.calls.length
        fireEvent.click(screen.getByRole('button', { name: 'Confirmar agendamento' }))

        // The 409 triggers a slot refresh; wait for it to finish before checking the warning.
        await waitFor(() => expect(getPublicAvailability.mock.calls.length).toBeGreaterThan(callsBeforeSubmit))
        await screen.findByRole('button', { name: '10:30' })

        expect(screen.getByRole('alert').textContent).toContain('Escolha outro horário')
    })

    it('shows the API error when the catalog cannot be loaded', async () => {
        getPublicAvailability.mockRejectedValue({
            response: { status: 404, data: { error: 'Barbearia ou serviço não encontrado.' } }
        })

        renderBooking()

        expect(await screen.findByRole('alert')).toBeTruthy()
        expect(screen.queryByText('Buscando horários...')).toBeNull()
    })
})
