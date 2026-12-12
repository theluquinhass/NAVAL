import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

let configured = true
let devices = []
const removed = []
const sendResults = new Map()

mock.module('../src/config/push.js', {
    namedExports: { getPushConfig: () => (configured ? { publicKey: 'p', privateKey: 'k', subject: 'mailto:a@b.com' } : null) }
})
mock.module('../src/services/notificationStore.js', {
    namedExports: {
        listPushDevices: async () => devices,
        removePushDevices: async (endpoints) => { removed.push(...endpoints) }
    }
})
const sentMessages = []
mock.module('../src/services/pushSender.js', {
    namedExports: {
        sendPush: async (config, device, message) => {
            sentMessages.push({ endpoint: device.endpoint, message })
            const result = sendResults.get(device.endpoint) ?? 'sent'
            if (result instanceof Error) throw result
            return result
        }
    }
})

const { buildBookingPush, notifyNewPublicBookingPush } = await import('../src/services/bookingPush.js')
after(() => mock.restoreAll())

beforeEach(() => {
    configured = true
    devices = [{ endpoint: 'https://fcm.googleapis.com/a' }, { endpoint: 'https://web.push.apple.com/b' }]
    removed.length = 0
    sentMessages.length = 0
    sendResults.clear()
})

test('texto do push não traz o nome do cliente, só serviço e horário de Fortaleza', () => {
    assert.deepEqual(buildBookingPush({ serviceName: 'Corte', startsAt: '2026-12-12T17:00:00.000Z', customerName: 'João' }), {
        title: 'Novo agendamento',
        body: 'Corte · sáb., 12/12 às 14:00',
        url: '/dashboard/agenda'
    })
})

test('envia para todos os aparelhos e remove os que saíram', async () => {
    sendResults.set('https://web.push.apple.com/b', 'gone')
    const result = await notifyNewPublicBookingPush({ barbershopId: 'shop-1', serviceName: 'Corte', startsAt: '2026-12-12T17:00:00.000Z', customerName: 'João' })

    assert.deepEqual(result, { sent: 1, removed: 1, failed: 0 })
    assert.deepEqual(removed, ['https://web.push.apple.com/b'])
    assert.ok(sentMessages.every(({ message }) => !JSON.stringify(message).includes('João')))
})

test('falha num aparelho não impede os outros e não lança', async () => {
    sendResults.set('https://fcm.googleapis.com/a', Object.assign(new Error('PUSH_SEND_FAILED'), { cause: { status: 503 } }))
    const originalError = console.error
    console.error = () => {}
    try {
        const result = await notifyNewPublicBookingPush({ barbershopId: 'shop-1', serviceName: 'Corte', startsAt: '2026-12-12T17:00:00.000Z' })
        assert.deepEqual(result, { sent: 1, removed: 0, failed: 1 })
    } finally {
        console.error = originalError
    }
})

test('sem VAPID configurado não faz nada', async () => {
    configured = false
    assert.equal(await notifyNewPublicBookingPush({ barbershopId: 'shop-1', serviceName: 'Corte', startsAt: '2026-12-12T17:00:00.000Z' }), 'not_configured')
    assert.equal(sentMessages.length, 0)
})

test('horário inválido nunca derruba o agendamento (não lança)', async () => {
    const originalError = console.error
    console.error = () => {}
    try {
        const result = await notifyNewPublicBookingPush({ barbershopId: 'shop-1', serviceName: 'Corte', startsAt: 'não é data' })
        assert.deepEqual(result, { sent: 0, removed: 0, failed: 1 })
    } finally {
        console.error = originalError
    }
})
