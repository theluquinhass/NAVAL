import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const sent = []
let target = { email: 'dono@barbearia.com', enabled: true, barbershopName: 'Barbearia do Zé' }
let configured = true
let sendError = null

mock.module('../src/services/notificationStore.js', {
    namedExports: { getBookingEmailTarget: async () => (typeof target === 'function' ? target() : target) }
})
mock.module('../src/config/email.js', {
    namedExports: {
        getEmailConfig: () => (configured ? { apiKey: 're_test', from: 'NAVAL <nao-responda@appnaval.com>' } : null),
        getAppOrigin: () => 'https://appnaval.com'
    }
})
mock.module('../src/services/resendClient.js', {
    namedExports: {
        sendEmail: async (config, message) => {
            if (sendError) throw sendError
            sent.push({ config, message })
            return { id: 'email_1' }
        }
    }
})

const { notifyNewPublicBooking } = await import('../src/services/bookingNotifier.js')
after(() => mock.restoreAll())

const BOOKING = { barbershopId: 'shop-1', customerName: 'João', customerPhone: '84996590488', serviceName: 'Corte', startsAt: '2026-12-05T17:00:00.000Z' }

beforeEach(() => {
    sent.length = 0
    target = { email: 'dono@barbearia.com', enabled: true, barbershopName: 'Barbearia do Zé' }
    configured = true
    sendError = null
})

test('envia o e-mail ao dono quando o aviso está ligado', async () => {
    assert.equal(await notifyNewPublicBooking(BOOKING), 'sent')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].message.to, 'dono@barbearia.com')
    assert.equal(sent[0].config.from, 'NAVAL <nao-responda@appnaval.com>')
    assert.match(sent[0].message.subject, /Novo agendamento: João/)
})

test('não envia com o aviso desligado, sem e-mail do dono ou sem Resend configurado', async () => {
    target = { ...target, enabled: false }
    assert.equal(await notifyNewPublicBooking(BOOKING), 'disabled')
    target = null
    assert.equal(await notifyNewPublicBooking(BOOKING), 'no_target')
    target = { email: 'dono@barbearia.com', enabled: true, barbershopName: 'X' }
    configured = false
    assert.equal(await notifyNewPublicBooking(BOOKING), 'not_configured')
    assert.equal(sent.length, 0)
})

test('falha no envio ou na leitura nunca lança erro (o agendamento já foi feito)', async () => {
    const originalError = console.error
    console.error = () => {}
    try {
        sendError = new Error('RESEND_REQUEST_FAILED')
        assert.equal(await notifyNewPublicBooking(BOOKING), 'failed')
        sendError = null
        target = () => { throw new Error('ADMIN_READ_FAILED') }
        assert.equal(await notifyNewPublicBooking(BOOKING), 'failed')
    } finally {
        console.error = originalError
    }
})
