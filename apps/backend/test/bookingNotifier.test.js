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

const pushed = []
mock.module('../src/services/bookingPush.js', {
    namedExports: { notifyNewPublicBookingPush: async (booking) => { pushed.push(booking); return { sent: 1, removed: 0, failed: 0 } } }
})

const { notifyNewPublicBooking, resetBookingNoticeThrottle } = await import('../src/services/bookingNotifier.js')
after(() => mock.restoreAll())

const BOOKING = { barbershopId: 'shop-1', customerName: 'João', customerPhone: '84996590488', serviceName: 'Corte', startsAt: '2026-12-05T17:00:00.000Z' }

beforeEach(() => {
    resetBookingNoticeThrottle()
    pushed.length = 0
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

test('manda o push no celular junto com o e-mail, mesmo quando o e-mail falha ou está desligado', async () => {
    sendError = new Error('RESEND_UNAVAILABLE')
    const originalError = console.error
    console.error = () => {}
    try {
        assert.equal(await notifyNewPublicBooking(BOOKING), 'failed')
    } finally {
        console.error = originalError
    }
    sendError = null
    target = { ...target, enabled: false }
    assert.equal(await notifyNewPublicBooking(BOOKING), 'disabled')
    assert.equal(pushed.length, 2)
    assert.equal(pushed[0].barbershopId, 'shop-1')
})

test('limita os avisos por barbearia: um script não consegue encher a caixa do dono', async () => {
    const results = []
    for (let attempt = 0; attempt < 12; attempt += 1) {
        results.push(await notifyNewPublicBooking({ ...BOOKING, customerName: `Cliente ${attempt}` }))
    }

    assert.deepEqual(results.slice(0, 10), Array(10).fill('sent'))
    assert.deepEqual(results.slice(10), ['throttled', 'throttled'])
    assert.equal(sent.length, 10)
    assert.equal(pushed.length, 10)
})

test('a cota de avisos é de cada barbearia, não global', async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) await notifyNewPublicBooking(BOOKING)

    assert.equal(await notifyNewPublicBooking(BOOKING), 'throttled')
    assert.equal(await notifyNewPublicBooking({ ...BOOKING, barbershopId: 'shop-2' }), 'sent')
})
