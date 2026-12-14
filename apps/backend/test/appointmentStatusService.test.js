import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

// Fake Supabase client: each terminal call (maybeSingle, or awaiting a list
// query) consumes the next queued result, so tests script the query sequence.
const results = []
const calls = []

function builder(table) {
    const query = {}
    for (const method of ['select', 'eq', 'update']) {
        query[method] = (...args) => {
            calls.push([table, method, ...args])
            return query
        }
    }
    query.maybeSingle = () => Promise.resolve(results.shift())
    query.then = (resolve, reject) => Promise.resolve(results.shift()).then(resolve, reject)
    return query
}

mock.module('../src/config/supabase.js', {
    namedExports: {
        supabase: { auth: {} },
        createUserClient: () => ({ from: (table) => builder(table) }),
        createPublicClient: () => ({ from: (table) => builder(table) })
    }
})

const { clearProfileCache } = await import('../src/services/barbershopService.js')
const { updateAppointmentStatus, statusTransitionError } = await import('../src/services/appointmentStatusService.js')

after(() => mock.restoreAll())

const NOW = new Date('2026-12-02T15:00:00Z')
const FUTURE = '2026-12-03T13:00:00Z'
const PAST = '2026-12-02T13:00:00Z'
const SHOP = { data: { id: 'shop-1' }, error: null }
const NO_PAYMENTS = { data: [], error: null }

const appointment = (overrides) => ({ data: { id: 'a1', starts_at: FUTURE, status: 'confirmed', ...overrides }, error: null })
const updated = (status) => ({ data: { id: 'a1', starts_at: FUTURE, status }, error: null })
const updateCall = () => calls.find((call) => call[1] === 'update')

beforeEach(() => {
    results.length = 0
    calls.length = 0
    clearProfileCache()
})

test('statusTransitionError allows cancel and undo only before the start', () => {
    const future = { starts_at: FUTURE }
    const past = { starts_at: PAST }

    assert.equal(statusTransitionError({ ...future, status: 'confirmed' }, 'cancelled', NOW), null)
    assert.equal(statusTransitionError({ ...future, status: 'cancelled' }, 'confirmed', NOW), null)
    assert.equal(statusTransitionError({ ...past, status: 'confirmed' }, 'cancelled', NOW), 'APPOINTMENT_ALREADY_STARTED')
    assert.equal(statusTransitionError({ ...past, status: 'cancelled' }, 'confirmed', NOW), 'APPOINTMENT_ALREADY_STARTED')
    assert.equal(statusTransitionError({ ...past, status: 'no_show' }, 'cancelled', NOW), 'APPOINTMENT_ALREADY_STARTED')
})

test('statusTransitionError keeps the no-show rules', () => {
    assert.equal(statusTransitionError({ starts_at: PAST, status: 'confirmed' }, 'no_show', NOW), null)
    assert.equal(statusTransitionError({ starts_at: PAST, status: 'no_show' }, 'confirmed', NOW), null)
    assert.equal(statusTransitionError({ starts_at: FUTURE, status: 'confirmed' }, 'no_show', NOW), 'APPOINTMENT_NOT_STARTED')
    assert.equal(statusTransitionError({ starts_at: PAST, status: 'cancelled' }, 'no_show', NOW), 'APPOINTMENT_CANCELLED')
    assert.equal(statusTransitionError({ starts_at: FUTURE, status: 'cancelled' }, 'no_show', NOW), 'APPOINTMENT_CANCELLED')
})

test('cancels an upcoming appointment without payments', async () => {
    results.push(SHOP, appointment(), NO_PAYMENTS, updated('cancelled'))

    const result = await updateAppointmentStatus('token', 'user-1', 'a1', 'cancelled', NOW)

    assert.equal(result.status, 'cancelled')
    assert.deepEqual(updateCall().slice(2), [{ status: 'cancelled' }])
    const paymentFilters = calls.filter((call) => call[0] === 'payments' && call[1] === 'eq').map((call) => call.slice(2))
    assert.deepEqual(paymentFilters, [['appointment_id', 'a1'], ['profile_id', 'shop-1']])
})

test('refuses to cancel an appointment that already started', async () => {
    results.push(SHOP, appointment({ starts_at: PAST }))

    await assert.rejects(updateAppointmentStatus('token', 'user-1', 'a1', 'cancelled', NOW), { message: 'APPOINTMENT_ALREADY_STARTED' })
    assert.equal(updateCall(), undefined)
})

test('refuses to cancel while a payment is not fully refunded', async () => {
    results.push(SHOP, appointment(), {
        data: [{ amount: '50.00', refunds: [{ amount: '20.00' }] }],
        error: null
    })

    await assert.rejects(updateAppointmentStatus('token', 'user-1', 'a1', 'cancelled', NOW), { message: 'APPOINTMENT_HAS_PAYMENT' })
    assert.equal(updateCall(), undefined)
})

test('allows cancelling once every payment was refunded', async () => {
    results.push(SHOP, appointment(), {
        data: [{ amount: '50.00', refunds: [{ amount: '30.00' }, { amount: '20.00' }] }],
        error: null
    }, updated('cancelled'))

    const result = await updateAppointmentStatus('token', 'user-1', 'a1', 'cancelled', NOW)

    assert.equal(result.status, 'cancelled')
})

test('fails closed when the payment lookup errors', async () => {
    results.push(SHOP, appointment(), { data: null, error: { code: '42501', message: 'denied' } })

    await assert.rejects(updateAppointmentStatus('token', 'user-1', 'a1', 'cancelled', NOW), { message: 'APPOINTMENT_STATUS_FAILED' })
    assert.equal(updateCall(), undefined)
})

test('undoes a cancellation and reports a slot taken in the meantime', async () => {
    results.push(SHOP, appointment({ status: 'cancelled' }), updated('confirmed'))
    const restored = await updateAppointmentStatus('token', 'user-1', 'a1', 'confirmed', NOW)
    assert.equal(restored.status, 'confirmed')
    assert.equal(calls.some((call) => call[0] === 'payments'), false)

    clearProfileCache()
    results.push(SHOP, appointment({ status: 'cancelled' }), { data: null, error: { code: '23P01' } })
    await assert.rejects(updateAppointmentStatus('token', 'user-1', 'a1', 'confirmed', NOW), { message: 'SLOT_TAKEN' })
})

test('desfazer cancelamento dentro de um bloqueio recebe SLOT_BLOCKED', async () => {
    results.push(SHOP, appointment({ status: 'cancelled' }), { data: null, error: { code: 'PT409' } })
    await assert.rejects(updateAppointmentStatus('token', 'user-1', 'a1', 'confirmed', NOW), { message: 'SLOT_BLOCKED' })
})

test('cancelling an already cancelled appointment is a no-op', async () => {
    results.push(SHOP, appointment({ status: 'cancelled' }))

    const unchanged = await updateAppointmentStatus('token', 'user-1', 'a1', 'cancelled', NOW)

    assert.equal(unchanged.status, 'cancelled')
    assert.equal(updateCall(), undefined)
})
