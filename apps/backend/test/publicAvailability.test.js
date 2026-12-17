import { after, before, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const calls = []
let busyTimes = []
let busyError = null
let hasService = true
let hasHours = true
let customHours = null
const appointmentInserts = []
let insertError = null

const barbershop = { id: 'shop-1', name: 'NAVAL' }
const service = { id: 'service-1', name: 'Corte', description: null, price: 25, duration: 30 }
// A date 10 days ahead: public bookings are limited to 90 days (BOOKING_TOO_FAR).
const date = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
const dayOfWeek = new Date(`${date}T12:00:00-03:00`).getUTCDay()

function queryResult(table) {
    const query = {
        select() { return this },
        eq() { return this },
        order() { return this },
        maybeSingle() {
            const data = table === 'services' ? (hasService ? { ...service, duration: service.duration } : null) : null
            return Promise.resolve({ data, error: null })
        },
        insert(payload) {
            appointmentInserts.push(payload)
            return Promise.resolve({ error: insertError })
        },
        then(resolve, reject) {
            const data = table === 'services'
                ? (hasService ? [service] : [])
                : (customHours ?? (hasHours ? [{ day_of_week: dayOfWeek, opens_at: '09:00:00', closes_at: '11:00:00' }] : []))
            return Promise.resolve({ data, error: null }).then(resolve, reject)
        }
    }
    return query
}

const fakeClient = {
    from(table) { return queryResult(table) },
    async rpc(name, args) {
        calls.push({ name, args })
        if (name === 'get_public_barbershop') return { data: [barbershop], error: null }
        if (name === 'get_public_booking_page') return { data: [], error: null }
        if (name === 'get_public_busy_times') return { data: busyTimes, error: busyError }
        throw new Error(`Unexpected RPC: ${name}`)
    }
}

const notices = []
mock.module('../src/services/bookingNotifier.js', {
    namedExports: { notifyNewPublicBooking: async (booking) => { notices.push(booking); return 'sent' } }
})

mock.module('../src/config/supabase.js', {
    namedExports: {
        createPublicClient: () => fakeClient,
        createUserClient: () => fakeClient,
        supabase: fakeClient
    }
})

let getPublicBookingData
before(async () => {
    ;({ getPublicBookingData } = await import('../src/services/schedulingService.js'))
})

after(() => mock.restoreAll())

function reset() {
    calls.length = 0
    busyTimes = []
    busyError = null
    hasService = true
    hasHours = true
    customHours = null
    appointmentInserts.length = 0
    insertError = null
    notices.length = 0
}

test('returns available slots when there are no appointments', async () => {
    reset()
    const result = await getPublicBookingData('naval', date, service.id)
    assert.deepEqual(result.slots, [
        `${date}T12:00:00.000Z`,
        `${date}T12:30:00.000Z`,
        `${date}T13:00:00.000Z`,
        `${date}T13:30:00.000Z`
    ])
})

async function slotsForDuration(duration) {
    const original = service.duration
    service.duration = duration
    try {
        return (await getPublicBookingData('naval', date, service.id)).slots
    } finally {
        service.duration = original
    }
}

test('serviço longo começa a cada 30 min, sem pular horário cheio', async () => {
    reset()
    // 40 min, 09:00–11:00: 09:00, 09:30 e 10:00 (não 09:00, 09:40, 10:20).
    assert.deepEqual(await slotsForDuration(40), [
        `${date}T12:00:00.000Z`,
        `${date}T12:30:00.000Z`,
        `${date}T13:00:00.000Z`
    ])
})

test('serviço curto começa a cada duração do serviço', async () => {
    reset()
    assert.deepEqual(await slotsForDuration(20), [
        `${date}T12:00:00.000Z`,
        `${date}T12:20:00.000Z`,
        `${date}T12:40:00.000Z`,
        `${date}T13:00:00.000Z`,
        `${date}T13:20:00.000Z`,
        `${date}T13:40:00.000Z`
    ])
})

test('serviço longo não oferece horário que cruza um agendamento', async () => {
    reset()
    busyTimes = [{ starts_at: `${date}T12:00:00.000Z`, ends_at: `${date}T12:40:00.000Z` }]
    assert.deepEqual(await slotsForDuration(40), [`${date}T13:00:00.000Z`])
})

test('removes slots that overlap confirmed busy times', async () => {
    reset()
    busyTimes = [{ starts_at: `${date}T12:30:00.000Z`, ends_at: `${date}T13:00:00.000Z` }]
    const result = await getPublicBookingData('naval', date, service.id)
    assert.deepEqual(result.slots, [`${date}T12:00:00.000Z`, `${date}T13:00:00.000Z`, `${date}T13:30:00.000Z`])
})

test('does not return slots before the current time', async () => {
    reset()
    const now = Date.parse(`${date}T12:45:00.000Z`)
    const nowMock = mock.method(Date, 'now', () => now)
    try {
        const result = await getPublicBookingData('naval', date, service.id)
        assert.deepEqual(result.slots, [`${date}T13:00:00.000Z`, `${date}T13:30:00.000Z`])
    } finally {
        nowMock.mock.restore()
    }
})

test('keeps the gap between multiple daily periods unavailable', async () => {
    reset()
    customHours = [
        { day_of_week: dayOfWeek, period_index: 0, opens_at: '09:00:00', closes_at: '11:00:00' },
        { day_of_week: dayOfWeek, period_index: 1, opens_at: '14:00:00', closes_at: '15:00:00' }
    ]
    const result = await getPublicBookingData('naval', date, service.id)
    assert.deepEqual(result.slots, [
        `${date}T12:00:00.000Z`,
        `${date}T12:30:00.000Z`,
        `${date}T13:00:00.000Z`,
        `${date}T13:30:00.000Z`,
        `${date}T17:00:00.000Z`,
        `${date}T17:30:00.000Z`
    ])
})

test('rejects public bookings during the gap between daily periods', async () => {
    reset()
    customHours = [
        { day_of_week: dayOfWeek, period_index: 0, opens_at: '09:00:00', closes_at: '11:00:00' },
        { day_of_week: dayOfWeek, period_index: 1, opens_at: '14:00:00', closes_at: '18:00:00' }
    ]

    const { createPublicAppointment } = await import('../src/services/schedulingService.js')
    await assert.rejects(
        createPublicAppointment('naval', {
            customerName: 'Cliente',
            customerPhone: '84999999999',
            serviceId: service.id,
            startsAt: `${date}T15:00:00.000Z`
        }),
        (error) => error.message === 'SLOT_UNAVAILABLE'
    )
    assert.equal(appointmentInserts.length, 0)
})

test('accepts a public booking that fits entirely inside a later period', async () => {
    reset()
    customHours = [
        { day_of_week: dayOfWeek, period_index: 0, opens_at: '09:00:00', closes_at: '11:00:00' },
        { day_of_week: dayOfWeek, period_index: 1, opens_at: '14:00:00', closes_at: '18:00:00' }
    ]

    const { createPublicAppointment } = await import('../src/services/schedulingService.js')
    const result = await createPublicAppointment('naval', {
        customerName: 'Cliente',
        customerPhone: '84999999999',
        serviceId: service.id,
        startsAt: `${date}T17:00:00.000Z`
    })

    assert.equal(result.status, 'confirmed')
    assert.equal(appointmentInserts.length, 1)
    // The owner is notified (in the background) with what the customer booked.
    assert.deepEqual(notices, [{
        barbershopId: 'shop-1',
        customerName: 'Cliente',
        customerPhone: '84999999999',
        serviceName: 'Corte',
        startsAt: `${date}T17:00:00.000Z`
    }])
})

test('returns no slots when the shop has no working hours for the day', async () => {
    reset()
    hasHours = false
    const result = await getPublicBookingData('naval', date, service.id)
    assert.deepEqual(result.slots, [])
    assert.equal(calls.some(({ name }) => name === 'get_public_busy_times'), false)
})

test('returns no slots when the requested service does not exist', async () => {
    reset()
    hasService = false
    const result = await getPublicBookingData('naval', date, service.id)
    assert.deepEqual(result.slots, [])
    assert.equal(calls.some(({ name }) => name === 'get_public_busy_times'), false)
})

test('propagates availability query errors with the established error code', async () => {
    reset()
    busyError = { message: 'RPC failed' }
    await assert.rejects(getPublicBookingData('naval', date, service.id), (error) => {
        assert.equal(error.message, 'PUBLIC_AVAILABILITY_FAILED')
        assert.equal(error.cause, busyError)
        return true
    })
})

test('calls the public availability RPC with exactly the slug and date', async () => {
    reset()
    await getPublicBookingData('naval', date, service.id)
    const availabilityCall = calls.find(({ name }) => name === 'get_public_busy_times')
    assert.deepEqual(availabilityCall, { name: 'get_public_busy_times', args: { p_slug: 'naval', p_date: date } })
})

test('does not send the legacy profile and date range parameters', async () => {
    reset()
    await getPublicBookingData('naval', date, service.id)
    const availabilityCall = calls.find(({ name }) => name === 'get_public_busy_times')
    assert.ok(availabilityCall)
    for (const oldParameter of ['p_profile_id', 'p_from', 'p_to']) {
        assert.equal(Object.hasOwn(availabilityCall.args, oldParameter), false)
    }
})

test('barbearia bloqueada não mostra serviços nem aceita agendamento', async () => {
    reset()
    const { createPublicAppointment } = await import('../src/services/schedulingService.js')
    barbershop.booking_enabled = false
    try {
        const result = await getPublicBookingData('naval', date, service.id)
        assert.equal(result.bookingEnabled, false)
        assert.deepEqual(result.services, [])
        assert.deepEqual(result.slots, [])
        assert.equal(calls.some((call) => call.name === 'get_public_busy_times'), false)

        await assert.rejects(
            createPublicAppointment('naval', { serviceId: service.id, startsAt: `${date}T12:00:00.000Z`, customerName: 'Ana', customerPhone: '85999991234' }),
            { message: 'BOOKING_DISABLED' }
        )
        assert.equal(appointmentInserts.length, 0)
    } finally {
        delete barbershop.booking_enabled
    }
})

test('barbearia com acesso informa que aceita agendamento', async () => {
    reset()
    const result = await getPublicBookingData('naval', date, service.id)
    assert.equal(result.bookingEnabled, true)
})

test('recusa agendamento público além de 90 dias sem gravar nada', async () => {
    reset()
    const { createPublicAppointment } = await import('../src/services/schedulingService.js')
    const farAway = new Date(Date.now() + 120 * 24 * 60 * 60 * 1000).toISOString()

    await assert.rejects(createPublicAppointment('naval', {
        customerName: 'Cliente',
        customerPhone: '84999999999',
        serviceId: service.id,
        startsAt: farAway
    }), { message: 'BOOKING_TOO_FAR' })
    assert.equal(appointmentInserts.length, 0)
    assert.equal(notices.length, 0)
})

test('aceita o 90º dia inteiro no calendário de Fortaleza e recusa o 91º', async (t) => {
    reset()
    // 2026-12-05 10:00 em Fortaleza: o 90º dia é 2027-03-05 (sexta-feira).
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-05T13:00:00.000Z') })
    customHours = [{ day_of_week: 5, opens_at: '09:00:00', closes_at: '18:00:00' }]
    const { createPublicAppointment } = await import('../src/services/schedulingService.js')
    const booking = (startsAt) => ({
        customerName: 'Cliente',
        customerPhone: '84999999999',
        serviceId: service.id,
        startsAt
    })

    // 14:00 do 90º dia fica depois de agora + 90 × 24 h, mas está no horizonte.
    await createPublicAppointment('naval', booking('2027-03-05T17:00:00.000Z'))
    assert.equal(appointmentInserts.length, 1)

    customHours = [{ day_of_week: 6, opens_at: '09:00:00', closes_at: '18:00:00' }]
    await assert.rejects(createPublicAppointment('naval', booking('2027-03-06T12:00:00.000Z')),
        { message: 'BOOKING_TOO_FAR' })
    assert.equal(appointmentInserts.length, 1)
})

test('cliente que tenta horário bloqueado só vê "horário ocupado"', async () => {
    reset()
    insertError = { code: 'PT409', message: 'Horário bloqueado na agenda.' }
    const { createPublicAppointment } = await import('../src/services/schedulingService.js')
    await assert.rejects(
        createPublicAppointment('naval', { serviceId: service.id, startsAt: `${date}T12:00:00.000Z`, customerName: 'Ana', customerPhone: '85999991234' }),
        { message: 'SLOT_TAKEN' }
    )
    assert.equal(notices.length, 0)
})
