import { describe, expect, it } from 'vitest'
import {
    daysSince,
    lastVisitSummary,
    renderReminderMessage,
    returnBadge,
    sendBlockReason,
    whatsappUrl
} from './returnReminder.js'

// 29/11/2026 12:00 in Fortaleza.
const NOW = new Date('2026-11-29T15:00:00.000Z')

describe('returnBadge', () => {
    it('shows the overdue days in gold for the queue', () => {
        expect(returnBadge({ returnStatus: 'due', daysSinceVisit: 42 }, NOW)).toEqual({ label: 'Há 42 dias', tone: 'brand' })
    })

    it('counts reminder days on the Fortaleza calendar', () => {
        // 27/11 23:30 in Fortaleza is 28/11 02:30Z: two calendar days before 29/11.
        expect(returnBadge({ returnStatus: 'notified', lastReminderAt: '2026-11-28T02:30:00.000Z' }, NOW).label).toBe('Avisado há 2 dias')
        expect(returnBadge({ returnStatus: 'notified', lastReminderAt: '2026-11-29T13:00:00.000Z' }, NOW).label).toBe('Avisado hoje')
        expect(daysSince('2026-11-28T15:00:00.000Z', NOW)).toBe(1)
    })

    it('shows the next appointment date and nothing for other states', () => {
        expect(returnBadge({ returnStatus: 'scheduled', nextAppointmentAt: '2026-11-30T13:00:00.000Z' }, NOW).label).toBe('Agendado 30/11')
        for (const returnStatus of ['on_time', 'no_history', 'opted_out']) {
            expect(returnBadge({ returnStatus }, NOW)).toBeNull()
        }
    })
})

describe('reminder message', () => {
    it('fills only the known variables with the first name', () => {
        const message = renderReminderMessage('Oi, {nome}! {negocio} · {dias} dias · {link} {outro}', {
            name: '  Ana Maria Souza ', barbershop: 'Barbearia do Zé', days: 42, link: 'https://naval.app/book/ze'
        })
        expect(message).toBe('Oi, Ana! Barbearia do Zé · 42 dias · https://naval.app/book/ze {outro}')
    })

    it('encodes accents and line breaks in the wa.me link', () => {
        expect(whatsappUrl('5584999991234', 'Olá, João!\nVolte')).toBe('https://wa.me/5584999991234?text=Ol%C3%A1%2C%20Jo%C3%A3o!%0AVolte')
    })

    it('summarizes the last visit', () => {
        expect(lastVisitSummary({ lastVisitAt: 'x', daysSinceVisit: 42, lastVisitService: 'Corte' })).toBe('Último atendimento há 42 dias · Corte')
        expect(lastVisitSummary({ lastVisitAt: 'x', daysSinceVisit: 0, lastVisitService: null })).toBe('Último atendimento hoje')
        expect(lastVisitSummary({ lastVisitAt: null })).toBeNull()
    })
})

describe('sendBlockReason', () => {
    const due = { returnStatus: 'due', whatsappNumber: '5584999991234', remindersOptOut: false }

    it('allows due and notified customers with a valid phone', () => {
        expect(sendBlockReason(due)).toBeNull()
        expect(sendBlockReason({ ...due, returnStatus: 'notified' })).toBeNull()
    })

    it('explains why sending is not possible', () => {
        expect(sendBlockReason({ ...due, returnStatus: 'scheduled' })).toMatch(/horário marcado/)
        expect(sendBlockReason({ ...due, returnStatus: 'opted_out', remindersOptOut: true })).toMatch(/não receber avisos/)
        expect(sendBlockReason({ ...due, whatsappNumber: null })).toMatch(/Telefone inválido/)
        expect(sendBlockReason(null)).toMatch(/Não foi possível/)
    })
})
