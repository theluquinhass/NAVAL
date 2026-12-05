import { after, mock, test } from 'node:test'
import assert from 'node:assert/strict'

let rows = []
let requestedLimit = null

function query() {
    return {
        select() { return this },
        eq() { return this },
        gt() { return this },
        lte() { return this },
        order() { return this },
        limit(value) {
            requestedLimit = value
            return Promise.resolve({ data: rows.slice(0, value), error: null })
        }
    }
}

mock.module('../src/config/supabase.js', {
    namedExports: { createUserClient: () => ({ from: () => query() }) }
})
mock.module('../src/services/barbershopService.js', {
    namedExports: { getBarbershopIdForUser: async () => 'shop-1' }
})

const { listNewPublicBookings } = await import('../src/services/notificationService.js')
after(() => mock.restoreAll())

function booking(index) {
    const createdAt = new Date(Date.UTC(2026, 11, 5, 10, index)).toISOString()
    return { id: `b${index}`, customer_name: `Cliente ${index}`, starts_at: createdAt, created_at: createdAt, service: { name: 'Corte' } }
}

test('mais de 20 agendamentos novos: devolve os 20 mais antigos e avisa que há mais', async () => {
    rows = Array.from({ length: 25 }, (_, index) => booking(index))

    const result = await listNewPublicBookings('t', 'u1', '2026-12-05T09:00:00.000Z', '2026-12-05T12:00:00.000Z')

    assert.equal(requestedLimit, 21)
    assert.equal(result.bookings.length, 20)
    assert.equal(result.hasMore, true)
    assert.equal(result.bookings[19].id, 'b19')
})

test('até 20 agendamentos novos: devolve todos, sem mais páginas', async () => {
    rows = Array.from({ length: 20 }, (_, index) => booking(index))

    const result = await listNewPublicBookings('t', 'u1', '2026-12-05T09:00:00.000Z', '2026-12-05T12:00:00.000Z')

    assert.equal(result.bookings.length, 20)
    assert.equal(result.hasMore, false)
    assert.deepEqual(result.bookings[0], {
        id: 'b0', customerName: 'Cliente 0', serviceName: 'Corte',
        startsAt: '2026-12-05T10:00:00.000Z', createdAt: '2026-12-05T10:00:00.000Z'
    })
})
