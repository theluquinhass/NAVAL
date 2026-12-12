import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const calls = []
let bookings = []
let hasMore = false

mock.module('../src/config/supabase.js', {
    namedExports: { supabase: {}, createUserClient: () => ({}), createPublicClient: () => ({}) }
})

mock.module('../src/services/notificationService.js', {
    namedExports: {
        getNotificationSettings: async (...args) => { calls.push(['get', ...args]); return { email: true, sound: false } },
        updateNotificationSettings: async (...args) => { calls.push(['put', ...args]); return args[2] },
        listNewPublicBookings: async (...args) => { calls.push(['list', ...args]); return { bookings, hasMore } }
    }
})

let pushError = null
mock.module('../src/services/pushService.js', {
    namedExports: {
        getPushPublicKey: () => 'BPUBLICKEY',
        savePushDevice: async (...args) => { calls.push(['pushSave', ...args]); if (pushError) throw pushError },
        removePushDevice: async (...args) => { calls.push(['pushRemove', ...args]) },
        sendTestPush: async (...args) => { calls.push(['pushTest', ...args]); if (pushError) throw pushError }
    }
})

const controller = await import('../src/controllers/notificationController.js')
after(() => mock.restoreAll())

function response() {
    return {
        statusCode: null, body: null,
        status(code) { this.statusCode = code; return this },
        json(body) { this.body = body; return this }
    }
}
const REQ = { accessToken: 't', user: { id: 'u1' } }

beforeEach(() => { calls.length = 0; bookings = []; hasMore = false; pushError = null })

test('lê e salva as preferências de aviso, validando os campos', async () => {
    let res = response()
    await controller.getNotificationSettingsController({ ...REQ }, res)
    assert.deepEqual(res.body, { settings: { email: true, sound: false } })

    res = response()
    await controller.putNotificationSettingsController({ ...REQ, body: { email: false, sound: true } }, res)
    assert.equal(res.statusCode, 200)
    assert.deepEqual(calls.at(-1), ['put', 't', 'u1', { email: false, sound: true }])

    for (const body of [{ email: 'sim', sound: true }, { email: true }, { email: true, sound: true, extra: 1 }, null]) {
        res = response()
        await controller.putNotificationSettingsController({ ...REQ, body }, res)
        assert.equal(res.statusCode, 400, JSON.stringify(body))
        assert.equal(res.body.code, 'VALIDATION_ERROR')
    }
})

test('primeira consulta sem "since" só devolve o horário do servidor', async () => {
    const res = response()
    await controller.getNewBookingsController({ ...REQ, query: {} }, res)
    assert.equal(res.statusCode, 200)
    assert.deepEqual(res.body.bookings, [])
    assert.ok(Date.parse(res.body.now) <= Date.now())
    assert.equal(calls.length, 0)
})

test('com "since" lista os agendamentos novos do link; "since" inválido é recusado', async () => {
    bookings = [{ id: 'a1', customerName: 'João' }]
    const since = new Date(Date.now() - 60_000).toISOString()
    let res = response()
    await controller.getNewBookingsController({ ...REQ, query: { since } }, res)
    assert.equal(res.statusCode, 200)
    assert.deepEqual(res.body.bookings, bookings)
    const [, token, userId, from, to] = calls[0]
    assert.deepEqual([token, userId], ['t', 'u1'])
    // Small overlap so a booking saved at the boundary is not missed (the panel dedupes by id).
    assert.ok(Date.parse(from) < Date.parse(since))
    assert.equal(to, res.body.now)

    res = response()
    await controller.getNewBookingsController({ ...REQ, query: { since: 'ontem' } }, res)
    assert.equal(res.statusCode, 400)
})

test('página cortada continua do último agendamento devolvido, sem pular os demais', async () => {
    bookings = [
        { id: 'a1', createdAt: '2026-12-05T10:00:00.000Z' },
        { id: 'a2', createdAt: '2026-12-05T10:05:00.000Z' }
    ]
    hasMore = true
    const res = response()
    await controller.getNewBookingsController({ ...REQ, query: { since: new Date(Date.now() - 60_000).toISOString() } }, res)
    assert.equal(res.statusCode, 200)
    assert.equal(res.body.now, '2026-12-05T10:05:00.000Z')
    assert.equal(res.body.hasMore, true)
})

test('"since" muito antigo é limitado às últimas 24 horas', async () => {
    const res = response()
    await controller.getNewBookingsController({ ...REQ, query: { since: '2020-01-01T00:00:00.000Z' } }, res)
    const from = Date.parse(calls[0][3])
    assert.ok(Date.now() - from <= 24 * 60 * 60 * 1000 + 1000)
})

const PUSH_BODY = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } }

test('push: devolve a chave pública e salva o aparelho validado', async () => {
    let res = response()
    controller.getPushPublicKeyController(REQ, res)
    assert.deepEqual(res.body, { publicKey: 'BPUBLICKEY' })

    res = response()
    res.end = function () { return this }
    await controller.postPushSubscriptionController({ ...REQ, body: PUSH_BODY, get: () => 'Mozilla/5.0 Teste' }, res)
    assert.equal(res.statusCode, 204)
    assert.deepEqual(calls[0], ['pushSave', 't', { endpoint: PUSH_BODY.endpoint, p256dh: PUSH_BODY.keys.p256dh, auth: PUSH_BODY.keys.auth }, 'Mozilla/5.0 Teste'])
})

test('push: recusa endereço que não é de serviço de push, sem salvar', async () => {
    const res = response()
    await controller.postPushSubscriptionController({ ...REQ, body: { ...PUSH_BODY, endpoint: 'https://169.254.169.254/x' } }, res)
    assert.equal(res.statusCode, 400)
    assert.equal(res.body.code, 'VALIDATION_ERROR')
    assert.equal(calls.length, 0)
})

test('push: teste traduz aparelho desativado (410) e push não configurado (503)', async () => {
    for (const [code, status] of [['PUSH_DEVICE_GONE', 410], ['PUSH_NOT_CONFIGURED', 503], ['PUSH_DEVICE_NOT_FOUND', 404]]) {
        pushError = new Error(code)
        const res = response()
        await controller.postPushTestController({ ...REQ, body: { endpoint: PUSH_BODY.endpoint } }, res)
        assert.equal(res.statusCode, status, code)
        assert.equal(res.body.code, code)
    }
})

test('push: desativar remove o aparelho do próprio dono', async () => {
    const res = response()
    res.end = function () { return this }
    await controller.deletePushSubscriptionController({ ...REQ, body: { endpoint: PUSH_BODY.endpoint } }, res)
    assert.equal(res.statusCode, 204)
    assert.deepEqual(calls[0], ['pushRemove', 't', PUSH_BODY.endpoint])
})

test('push: dono sem assinatura recebe 402 ao ativar', async () => {
    pushError = new Error('SUBSCRIPTION_REQUIRED')
    const res = response()
    await controller.postPushSubscriptionController({ ...REQ, body: PUSH_BODY, get: () => '' }, res)
    assert.equal(res.statusCode, 402)
    assert.equal(res.body.code, 'SUBSCRIPTION_REQUIRED')
})
