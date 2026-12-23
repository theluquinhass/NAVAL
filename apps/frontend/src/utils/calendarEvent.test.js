import { describe, expect, it } from 'vitest'
import {
    addMinutes,
    appointmentCancellationMessage,
    appointmentConfirmationMessage,
    appointmentReminderMessage,
    appointmentEvent,
    brWhatsappNumber,
    buildIcs,
    googleCalendarUrl,
    icsDataUrl
} from './calendarEvent.js'

const EVENT = {
    uid: 'appointment-1@naval',
    title: 'Corte degradê – Barbearia do Tiago',
    description: 'Chegue com alguns minutos de antecedência.',
    location: 'Barbearia do Tiago',
    // 10:30 in Fortaleza (UTC-3).
    startsAt: '2026-12-01T13:30:00.000Z',
    endsAt: '2026-12-01T14:00:00.000Z',
    now: new Date('2026-11-30T12:00:00.000Z')
}

function unfold(ics) {
    return ics.replace(/\r\n /g, '')
}

describe('addMinutes', () => {
    it('soma minutos a um instante ISO', () => {
        expect(addMinutes('2026-12-01T13:30:00.000Z', 45)).toBe('2026-12-01T14:15:00.000Z')
    })
})

describe('buildIcs', () => {
    it('gera um VEVENT com horários em UTC, UID estável e alarme 1h antes', () => {
        const ics = buildIcs(EVENT)

        expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
        expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
        expect(ics).toContain('\r\nUID:appointment-1@naval\r\n')
        expect(ics).toContain('\r\nDTSTAMP:20261130T120000Z\r\n')
        expect(ics).toContain('\r\nDTSTART:20261201T133000Z\r\n')
        expect(ics).toContain('\r\nDTEND:20261201T140000Z\r\n')
        expect(ics).toContain('\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\n')
        expect(ics).toContain('\r\nTRIGGER:-PT60M\r\n')
    })

    it('aceita outro tempo de alarme', () => {
        expect(buildIcs({ ...EVENT, alarmMinutes: 1440 })).toContain('\r\nTRIGGER:-PT1440M\r\n')
    })

    it('um horário noturno em Fortaleza cai no dia seguinte em UTC', () => {
        const ics = buildIcs({ ...EVENT, startsAt: '2027-01-01T02:30:00.000Z', endsAt: '2027-01-01T03:00:00.000Z' })
        // 31/12/2026 23:30 in Fortaleza.
        expect(ics).toContain('\r\nDTSTART:20270101T023000Z\r\n')
        expect(ics).toContain('\r\nDTEND:20270101T030000Z\r\n')
    })

    it('escapa vírgula, ponto e vírgula, barra invertida e quebra de linha', () => {
        const ics = unfold(buildIcs({ ...EVENT, title: 'Corte, barba; sobrancelha', description: 'Linha 1\nLinha 2 \\ fim' }))
        expect(ics).toContain('\r\nSUMMARY:Corte\\, barba\\; sobrancelha\r\n')
        expect(ics).toContain('\r\nDESCRIPTION:Linha 1\\nLinha 2 \\\\ fim\r\n')
    })

    it('dobra linhas acima de 75 octetos sem partir caracteres multibyte', () => {
        const title = 'Corte degradê com acabamento navalhado ✂️ e sobrancelha — Barbearia São João do Sabugi'
        const ics = buildIcs({ ...EVENT, title })
        const encoder = new TextEncoder()

        for (const line of ics.split('\r\n')) {
            expect(encoder.encode(line).length).toBeLessThanOrEqual(75)
            expect(line).not.toContain('�')
        }
        expect(unfold(ics)).toContain(`\r\nSUMMARY:${title}\r\n`)
    })

    it('omite descrição e local vazios', () => {
        const ics = buildIcs({ ...EVENT, description: '', location: '' })
        expect(ics).not.toContain('LOCATION:')
        expect(ics).not.toMatch(/\r\nDESCRIPTION:Chegue/)
    })
})

describe('icsDataUrl', () => {
    it('embute o .ics como data URL decodificável', () => {
        const ics = buildIcs(EVENT)
        const url = icsDataUrl(ics)
        expect(url.startsWith('data:text/calendar;charset=utf-8,')).toBe(true)
        expect(decodeURIComponent(url.slice(url.indexOf(',') + 1))).toBe(ics)
    })
})

describe('googleCalendarUrl', () => {
    it('monta o link de criação de evento com datas em UTC e fuso de Fortaleza', () => {
        const url = new URL(googleCalendarUrl(EVENT))
        expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render')
        expect(url.searchParams.get('action')).toBe('TEMPLATE')
        expect(url.searchParams.get('text')).toBe(EVENT.title)
        expect(url.searchParams.get('dates')).toBe('20261201T133000Z/20261201T140000Z')
        expect(url.searchParams.get('details')).toBe(EVENT.description)
        expect(url.searchParams.get('location')).toBe(EVENT.location)
        expect(url.searchParams.get('ctz')).toBe('America/Fortaleza')
    })
})

describe('appointmentEvent', () => {
    it('monta o evento do agendamento com UID estável', () => {
        const event = appointmentEvent({
            id: 'abc',
            barbershop: 'Barbearia do Tiago',
            service: 'Corte',
            startsAt: '2026-12-01T13:30:00.000Z',
            endsAt: '2026-12-01T14:00:00.000Z'
        })
        expect(event).toMatchObject({
            uid: 'abc@naval',
            title: 'Corte – Barbearia do Tiago',
            location: 'Barbearia do Tiago',
            startsAt: '2026-12-01T13:30:00.000Z',
            endsAt: '2026-12-01T14:00:00.000Z'
        })
    })

    it('usa o horário no UID quando não há id', () => {
        const event = appointmentEvent({ barbershop: 'B', service: 'S', startsAt: '2026-12-01T13:30:00.000Z', endsAt: '2026-12-01T14:00:00.000Z' })
        expect(event.uid).toBe('2026-12-01T13:30:00.000Z@naval')
    })
})

describe('brWhatsappNumber', () => {
    it.each([
        ['(84) 99999-1234', '5584999991234'],
        ['84 3421-1234', '558434211234'],
        ['+55 84 99999-1234', '5584999991234'],
        ['5584999991234', '5584999991234'],
        ['558434211234', '558434211234'],
        // Same rule as normalize_br_phone(): mobile without the 9, trunk zero.
        ['84 9659-0488', '5584996590488'],
        ['558496590488', '5584996590488'],
        ['(084) 99659-0488', '5584996590488']
    ])('normaliza %s para %s', (phone, expected) => {
        expect(brWhatsappNumber(phone)).toBe(expected)
    })

    it.each([[''], [null], [undefined], ['1234'], ['999991234'], ['+1 415 555 0100 99']])('rejeita %s', (phone) => {
        expect(brWhatsappNumber(phone)).toBeNull()
    })
})

describe('appointmentConfirmationMessage', () => {
    it('monta a confirmação em pt-BR com dia e hora de Fortaleza e o link da agenda', () => {
        const message = appointmentConfirmationMessage({
            customerName: 'Bia Lima',
            barbershop: 'Barbearia do Tiago',
            service: 'Corte',
            // 31/12/2026 23:30 in Fortaleza.
            startsAt: '2027-01-01T02:30:00.000Z',
            calendarUrl: 'https://calendar.google.com/calendar/render?x=1'
        })
        expect(message).toBe([
            'Olá, Bia! Seu horário na Barbearia do Tiago está confirmado.',
            'Serviço: Corte',
            'Quando: quinta-feira, 31/12 às 23:30',
            '',
            'Adicione à sua agenda para receber um lembrete: https://calendar.google.com/calendar/render?x=1'
        ].join('\n'))
    })
})

describe('appointmentReminderMessage', () => {
    it('lembra o horário com dia e hora de Fortaleza e pede aviso se o cliente não puder vir', () => {
        const message = appointmentReminderMessage({
            customerName: 'Bia Lima',
            barbershop: 'Barbearia do Tiago',
            service: 'Corte',
            // 31/12/2026 23:30 in Fortaleza.
            startsAt: '2027-01-01T02:30:00.000Z'
        })
        expect(message).toBe([
            'Olá, Bia! Passando para lembrar do seu horário na Barbearia do Tiago.',
            'Serviço: Corte',
            'Quando: quinta-feira, 31/12 às 23:30',
            '',
            'Se não puder vir, me avise por aqui para eu liberar o horário.'
        ].join('\n'))
    })

    it('cumprimenta sem nome quando o cliente não tem nome', () => {
        const message = appointmentReminderMessage({ customerName: '  ', barbershop: 'X', service: 'Corte', startsAt: '2027-01-01T02:30:00.000Z' })
        expect(message.startsWith('Olá! Passando para lembrar')).toBe(true)
    })
})

describe('appointmentCancellationMessage', () => {
    const values = { customerName: 'Bia Lima', barbershop: 'Barbearia do Tiago', service: 'Corte', startsAt: '2027-01-01T02:30:00.000Z' }

    it('avisa o cancelamento com dia, hora e o motivo escrito pelo dono', () => {
        expect(appointmentCancellationMessage({ ...values, reason: '  Fiquei doente.  ' })).toBe([
            'Olá, Bia! Infelizmente precisei cancelar seu horário na Barbearia do Tiago.',
            'Serviço: Corte',
            'Quando: quinta-feira, 31/12 às 23:30',
            'Motivo: Fiquei doente.',
            '',
            'Desculpe o transtorno. Se quiser remarcar, é só me responder por aqui.'
        ].join('\n'))
    })

    it('omite a linha do motivo quando o dono não escreve nada', () => {
        const message = appointmentCancellationMessage({ ...values, reason: '   ' })
        expect(message).not.toContain('Motivo')
        expect(message.split('\n')).toHaveLength(5)
    })
})
