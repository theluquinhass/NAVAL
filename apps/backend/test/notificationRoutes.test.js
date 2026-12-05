import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const calls = []
let bookings = []
let hasMore = false

mock.module('../src/services/notificationService.js', {
    namedExports: {
        getNotificationSettings: async (...args) => { calls.push(['get', ...args]); return { email: true, sound: false } },
        updateNotificationSettings: async (...args) => { calls.push(['put', ...args]); return args[2] },
        listNewPublicBookings: async (...args) => { calls.push(['list', ...args]); return { bookings, hasMore } }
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

beforeEach(() => { calls.length = 0; bookings = []; hasMore = false })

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
