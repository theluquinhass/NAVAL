import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBookingEmail } from '../src/services/bookingEmail.js'

const BOOKING = {
    barbershopName: 'Barbearia do Zé',
    customerName: 'João Silva',
    customerPhone: '84996590488',
    serviceName: 'Corte degradê',
    startsAt: '2026-12-05T17:00:00.000Z',
    appOrigin: 'https://appnaval.com'
}

test('e-mail de novo agendamento traz cliente, serviço, horário de Fortaleza e link para a agenda', () => {
    const email = buildBookingEmail(BOOKING)
    assert.equal(email.subject, 'Novo agendamento: João Silva · sáb., 05/12 às 14:00')
    for (const part of ['João Silva', 'Corte degradê', 'sábado, 05/12', '14:00', '(84) 99659-0488', 'Barbearia do Zé']) {
        assert.match(email.html, new RegExp(part.replace(/[()]/g, '\\$&')), part)
        assert.match(email.text, new RegExp(part.replace(/[()]/g, '\\$&')), part)
    }
    assert.match(email.html, /href="https:\/\/appnaval.com\/dashboard\/agenda"/)
    assert.match(email.text, /https:\/\/appnaval.com\/dashboard\/agenda/)
})

test('escapa os dados digitados pelo cliente no HTML', () => {
    const email = buildBookingEmail({ ...BOOKING, customerName: '<img src=x onerror=alert(1)>' })
    assert.doesNotMatch(email.html, /<img src=x/)
    assert.match(email.html, /&lt;img src=x onerror=alert\(1\)&gt;/)
    assert.doesNotMatch(email.subject, /[<>]/)
})
