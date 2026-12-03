import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

// Fake Supabase client: every terminal call (maybeSingle/single/rpc) consumes
// the next queued result, so each test scripts the exact query sequence.
const results = []
const calls = []

function builder(table) {
    const query = {}
    for (const method of ['select', 'eq', 'insert', 'update', 'order']) {
        query[method] = (...args) => {
            calls.push([table, method, ...args])
            return query
        }
    }
    query.maybeSingle = () => Promise.resolve(results.shift())
    query.single = () => Promise.resolve(results.shift())
    return query
}

const fakeClient = {
    from: (table) => builder(table),
    rpc: (name, args) => {
        calls.push(['rpc', name, args])
        return Promise.resolve(results.shift())
    }
}

mock.module('../src/config/supabase.js', {
    namedExports: {
        supabase: { auth: {} },
        createUserClient: () => fakeClient,
        createPublicClient: () => fakeClient
    }
})

const { clearProfileCache } = await import('../src/services/barbershopService.js')
const service = await import('../src/services/returnReminderService.js')
const { updateAppointmentStatus } = await import('../src/services/appointmentStatusService.js')

const SHOP = { data: { id: 'shop-1' }, error: null }
const KEY = '8d8c9f3a-59f0-4d8c-9f0a-112233445566'

function statusRow(overrides = {}) {
    return {
        id: 'c1', name: 'Ana', phone: '(84) 99999-1234', phone_normalized: '84999991234',
        reminders_opt_out: false, created_at: 'x', updated_at: 'y', return_status: 'due',
        last_visit_at: '2026-10-30T13:00:00Z', last_visit_service: 'Corte', next_appointment_at: null,
        days_since_visit: 30, last_reminder_at: null, return_interval_days: 30,
        total_count: 12, due_count: 3, ...overrides
    }
}

beforeEach(() => {
    results.length = 0
    calls.length = 0
    clearProfileCache()
})

after(() => mock.restoreAll())

test('maps the status rows and exposes the wa.me number with country code', async () => {
    results.push(SHOP, { data: [statusRow(), statusRow({ id: 'c2', phone_normalized: '8433334444' }), statusRow({ id: 'c3', phone_normalized: null })], error: null })

    const result = await service.listCustomersWithReturnStatus('token', 'user-1', {
        search: 'an', returnStatus: 'due', pagination: { limit: 50, offset: 0 }
    })

    assert.equal(result.total, 12)
    assert.equal(result.dueCount, 3)
    assert.equal(result.rows[0].whatsappNumber, '5584999991234')
    assert.equal(result.rows[0].phoneKind, 'mobile')
    assert.equal(result.rows[1].phoneKind, 'landline')
    assert.equal(result.rows[2].whatsappNumber, null)
    assert.equal(result.rows[2].phoneKind, 'invalid')
    const rpc = calls.find((call) => call[0] === 'rpc')
    assert.deepEqual(rpc[2], { p_search: 'an', p_only_due: true, p_customer_id: null, p_limit: 50, p_offset: 0 })
})

test('an empty later page still reports the queue totals', async () => {
    results.push(SHOP, { data: [], error: null }, { data: [statusRow({ total_count: 7, due_count: 2 })], error: null })

    const result = await service.listCustomersWithReturnStatus('token', 'user-1', { pagination: { limit: 50, offset: 100 } })

    assert.deepEqual(result.rows, [])
    assert.equal(result.total, 7)
    assert.equal(result.dueCount, 2)
})

test('records a reminder for an own customer', async () => {
    results.push(SHOP, { data: { id: 'c1' }, error: null }, { data: { id: 'r1', customerId: 'c1' }, error: null })

    const result = await service.recordReminder('token', 'user-1', 'c1', { message: 'Oi', idempotencyKey: KEY })

    assert.deepEqual(result, { reminder: { id: 'r1', customerId: 'c1' }, replayed: false })
    const insert = calls.find((call) => call[1] === 'insert')
    assert.deepEqual(insert[2], {
        profile_id: 'shop-1', customer_id: 'c1', sent_by: 'user-1', channel: 'whatsapp', message: 'Oi', idempotency_key: KEY
    })
})

test('replaying the same key returns the stored reminder instead of a duplicate', async () => {
    results.push(
        SHOP,
        { data: { id: 'c1' }, error: null },
        { data: null, error: { code: '23505' } },
        { data: { id: 'r1', customerId: 'c1' }, error: null }
    )

    const result = await service.recordReminder('token', 'user-1', 'c1', { message: 'Oi', idempotencyKey: KEY })

    assert.deepEqual(result, { reminder: { id: 'r1', customerId: 'c1' }, replayed: true })
})

test('a key already used for another customer is a conflict', async () => {
    results.push(
        SHOP,
        { data: { id: 'c1' }, error: null },
        { data: null, error: { code: '23505' } },
        { data: { id: 'r9', customerId: 'c9' }, error: null }
    )

    await assert.rejects(
        service.recordReminder('token', 'user-1', 'c1', { message: 'Oi', idempotencyKey: KEY }),
        { message: 'REMINDER_KEY_CONFLICT' }
    )
})

test('a customer outside the tenant is not found', async () => {
    results.push(SHOP, { data: null, error: null })

    await assert.rejects(
        service.recordReminder('token', 'user-1', 'other', { message: 'Oi', idempotencyKey: KEY }),
        { message: 'CUSTOMER_NOT_FOUND' }
    )
})

test('return info for a customer outside the tenant is not found', async () => {
    results.push(SHOP, { data: [], error: null })

    await assert.rejects(service.getCustomerReturnInfo('token', 'user-1', 'other'), { message: 'CUSTOMER_NOT_FOUND' })
})

test('settings include the default template', async () => {
    results.push({ data: { returnIntervalDays: 30, reminderTemplate: null }, error: null })

    const settings = await service.getReturnReminderSettings('token', 'user-1')

    assert.equal(settings.returnIntervalDays, 30)
    assert.match(settings.defaultTemplate, /\{link\}/)
    assert.match(settings.optOutNotice, /não quiser mais receber/)
})

const NOW = new Date('2026-11-29T15:00:00Z')
const appointment = (overrides) => ({ data: { id: 'a1', starts_at: '2026-11-29T13:00:00Z', status: 'confirmed', ...overrides }, error: null })

test('marks a started appointment as no-show', async () => {
    results.push(SHOP, appointment(), { data: { id: 'a1', status: 'no_show' }, error: null })

    const updated = await updateAppointmentStatus('token', 'user-1', 'a1', 'no_show', NOW)

    assert.equal(updated.status, 'no_show')
    assert.deepEqual(calls.find((call) => call[1] === 'update').slice(2), [{ status: 'no_show' }])
})

test('refuses future or cancelled appointments and maps slot conflicts', async () => {
    results.push(SHOP, appointment({ starts_at: '2026-11-29T16:00:00Z' }))
    await assert.rejects(updateAppointmentStatus('token', 'user-1', 'a1', 'no_show', NOW), { message: 'APPOINTMENT_NOT_STARTED' })

    clearProfileCache()
    results.push(SHOP, appointment({ status: 'cancelled' }))
    await assert.rejects(updateAppointmentStatus('token', 'user-1', 'a1', 'no_show', NOW), { message: 'APPOINTMENT_CANCELLED' })

    clearProfileCache()
    results.push(SHOP, appointment({ status: 'no_show' }), { data: null, error: { code: '23P01' } })
    await assert.rejects(updateAppointmentStatus('token', 'user-1', 'a1', 'confirmed', NOW), { message: 'SLOT_TAKEN' })

    clearProfileCache()
    results.push(SHOP, { data: null, error: null })
    await assert.rejects(updateAppointmentStatus('token', 'user-1', 'a1', 'no_show', NOW), { message: 'APPOINTMENT_NOT_FOUND' })
})

test('setting the same status again is a no-op', async () => {
    results.push(SHOP, appointment({ status: 'no_show' }))

    const unchanged = await updateAppointmentStatus('token', 'user-1', 'a1', 'no_show', NOW)

    assert.equal(unchanged.status, 'no_show')
    assert.equal(calls.some((call) => call[1] === 'update'), false)
})
