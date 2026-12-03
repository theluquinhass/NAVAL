import { after, before, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { REMINDER_OPT_OUT_NOTICE } from '../src/validation/returnReminderValidation.js'

// The subscription gate is covered by billingRoutes.test.js; here access is granted.
mock.module('../src/services/billingAccessService.js', {
    namedExports: {
        getBillingAccess: async () => ({ status: 'active', hasAccess: true }),
        getOwnerBillingRow: async () => null,
        clearBillingAccessCache: () => {}
    }
})

const calls = []
let behavior = {}

mock.module('../src/config/supabase.js', {
    namedExports: {
        supabase: {
            auth: {
                async getUser(token) {
                    if (token === 'valid-token') return { data: { user: { id: 'user-1' } }, error: null }
                    return { data: { user: null }, error: new Error('invalid token') }
                }
            }
        },
        createUserClient: () => ({}),
        createPublicClient: () => ({})
    }
})

function recorded(name, fallback) {
    return async (...args) => {
        calls.push([name, ...args.slice(2)])
        if (behavior[name]) return behavior[name](...args)
        return fallback
    }
}

mock.module('../src/services/returnReminderService.js', {
    namedExports: {
        listCustomersWithReturnStatus: recorded('list', { rows: [{ id: 'c1', returnStatus: 'due' }], total: 1, dueCount: 1 }),
        getCustomerReturnInfo: recorded('returnInfo', { returnStatus: 'due' }),
        setCustomerOptOut: recorded('optOut', { id: 'c1', remindersOptOut: true }),
        recordReminder: recorded('remind', { reminder: { id: 'r1' }, replayed: false }),
        getReturnReminderSettings: recorded('getSettings', { returnIntervalDays: 30, reminderTemplate: null, defaultTemplate: 'x {link}' }),
        updateReturnReminderSettings: recorded('putSettings', { returnIntervalDays: 45, reminderTemplate: null, defaultTemplate: 'x {link}' })
    }
})

mock.module('../src/services/customerService.js', {
    namedExports: {
        createCustomer: async () => ({}),
        eraseCustomer: recorded('erase', undefined),
        getCustomer: async () => ({ id: 'c1', name: 'Ana' }),
        getCustomerAppointments: async () => [],
        updateCustomer: async () => ({})
    }
})

mock.module('../src/services/appointmentStatusService.js', {
    namedExports: {
        updateAppointmentStatus: recorded('status', { id: 'a1', status: 'no_show' })
    }
})

const CUSTOMER = '8d8c9f3a-59f0-4d8c-9f0a-112233445566'
const KEY = '1d8c9f3a-59f0-4d8c-9f0a-112233445566'
const SENT_MESSAGE = `Oi! ${REMINDER_OPT_OUT_NOTICE}`

let server
let baseUrl
before(async () => {
    const { default: app } = await import('../src/app.js')
    server = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    baseUrl = `http://127.0.0.1:${server.address().port}`
})

beforeEach(() => {
    calls.length = 0
    behavior = {}
})

after(async () => {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    mock.restoreAll()
})

async function request(method, path, body) {
    const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
    })
    return { status: response.status, body: await response.json(), headers: response.headers }
}

test('GET /customers returns the queue total and forwards the due filter', async () => {
    const response = await request('GET', '/customers?returnStatus=due&search=an&limit=20')

    assert.equal(response.status, 200)
    assert.equal(response.body.dueCount, 1)
    assert.equal(response.headers.get('x-total-count'), '1')
    assert.deepEqual(calls[0], ['list', { search: 'an', pagination: { limit: 20, offset: 0 }, returnStatus: 'due' }])
})

test('GET /customers rejects unknown return filters', async () => {
    const response = await request('GET', '/customers?returnStatus=notified')

    assert.equal(response.status, 400)
    assert.equal(response.body.code, 'VALIDATION_ERROR')
    assert.equal(calls.length, 0)
})

test('GET /customers/:id includes returnInfo', async () => {
    const response = await request('GET', `/customers/${CUSTOMER}`)

    assert.equal(response.status, 200)
    assert.deepEqual(response.body.returnInfo, { returnStatus: 'due', remindersOptOutAt: null })
})

test('POST reminders answers 201 first and 200 on an idempotent replay', async () => {
    const created = await request('POST', `/customers/${CUSTOMER}/reminders`, { message: SENT_MESSAGE, idempotencyKey: KEY })
    assert.equal(created.status, 201)

    behavior.remind = async () => ({ reminder: { id: 'r1' }, replayed: true })
    const replay = await request('POST', `/customers/${CUSTOMER}/reminders`, { message: SENT_MESSAGE, idempotencyKey: KEY })
    assert.equal(replay.status, 200)
    assert.deepEqual(replay.body.reminder, { id: 'r1' })
})

test('POST reminders maps other-tenant customers to 404 and key reuse to 409', async () => {
    behavior.remind = async () => { throw new Error('CUSTOMER_NOT_FOUND') }
    const missing = await request('POST', `/customers/${CUSTOMER}/reminders`, { message: SENT_MESSAGE, idempotencyKey: KEY })
    assert.equal(missing.status, 404)
    assert.equal(missing.body.code, 'CUSTOMER_NOT_FOUND')

    behavior.remind = async () => { throw new Error('REMINDER_KEY_CONFLICT') }
    const conflict = await request('POST', `/customers/${CUSTOMER}/reminders`, { message: SENT_MESSAGE, idempotencyKey: KEY })
    assert.equal(conflict.status, 409)

    const invalid = await request('POST', `/customers/${CUSTOMER}/reminders`, { message: '', idempotencyKey: KEY })
    assert.equal(invalid.status, 400)
})

test('PATCH /customers/:id toggles the opt-out', async () => {
    const response = await request('PATCH', `/customers/${CUSTOMER}`, { remindersOptOut: true })

    assert.equal(response.status, 200)
    assert.deepEqual(calls[0], ['optOut', CUSTOMER, true])
    assert.equal((await request('PATCH', '/customers/not-a-uuid', { remindersOptOut: true })).status, 400)
})

test('PUT /profile/return-reminder validates before saving', async () => {
    const invalid = await request('PUT', '/profile/return-reminder', { returnIntervalDays: 30, reminderTemplate: 'Sem link' })
    assert.equal(invalid.status, 400)
    assert.match(invalid.body.error, /\{link\}/)
    assert.equal(calls.length, 0)

    const saved = await request('PUT', '/profile/return-reminder', { returnIntervalDays: 45, reminderTemplate: null })
    assert.equal(saved.status, 200)
    assert.equal(saved.body.settings.returnIntervalDays, 45)

    const read = await request('GET', '/profile/return-reminder')
    assert.equal(read.status, 200)
    assert.equal(read.body.settings.returnIntervalDays, 30)
})

test('PATCH /appointments/:id/status maps domain errors to HTTP', async () => {
    const ok = await request('PATCH', `/appointments/${CUSTOMER}/status`, { status: 'no_show' })
    assert.equal(ok.status, 200)

    for (const [code, status] of [
        ['APPOINTMENT_NOT_STARTED', 400], ['SLOT_TAKEN', 409], ['APPOINTMENT_NOT_FOUND', 404], ['APPOINTMENT_CANCELLED', 409],
        ['APPOINTMENT_ALREADY_STARTED', 409], ['APPOINTMENT_HAS_PAYMENT', 409]
    ]) {
        behavior.status = async () => { throw new Error(code) }
        const response = await request('PATCH', `/appointments/${CUSTOMER}/status`, { status: 'confirmed' })
        assert.equal(response.status, status, code)
        assert.equal(response.body.code, code)
    }

    assert.equal((await request('PATCH', `/appointments/${CUSTOMER}/status`, { status: 'deleted' })).status, 400)
    assert.equal((await request('PATCH', '/appointments/x/status', { status: 'no_show' })).status, 400)
})

test('DELETE /customers/:id exclui o cliente e responde 204', async () => {
    const response = await fetch(`${baseUrl}/customers/${CUSTOMER}`, {
        method: 'DELETE', headers: { authorization: 'Bearer valid-token' }
    })
    assert.equal(response.status, 204)
    assert.deepEqual(calls, [['erase']])
})

test('DELETE /customers/:id valida o id e traduz cliente de outra barbearia em 404', async () => {
    assert.equal((await request('DELETE', '/customers/not-a-uuid')).status, 400)

    behavior.erase = async () => { throw new Error('CUSTOMER_NOT_FOUND') }
    const missing = await request('DELETE', `/customers/${CUSTOMER}`)
    assert.equal(missing.status, 404)
    assert.equal(missing.body.code, 'CUSTOMER_NOT_FOUND')
})
