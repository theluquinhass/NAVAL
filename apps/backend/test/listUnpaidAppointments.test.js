import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

// 1,200 confirmed appointments in the period; every even one is paid.
const ROWS = Array.from({ length: 1200 }, (_, index) => ({
    id: `a${String(index).padStart(4, '0')}`,
    status: 'confirmed',
    starts_at: new Date(Date.UTC(2026, 11, 1, 12) + index * 60_000).toISOString(),
    payments: index % 2 === 0 ? [{ amount: '35.00', refunds: [] }] : []
}))
const ranges = []
let orderings = []

function builder() {
    const query = {
        select() { return this },
        eq() { return this },
        gte() { return this },
        lt() { return this },
        order(column, options) { orderings.push([column, options?.ascending !== false]); return this },
        range(from, to) {
            ranges.push([from, to])
            const ascending = orderings[0]?.[1] !== false
            const sorted = ascending ? ROWS : [...ROWS].reverse()
            return Promise.resolve({ data: sorted.slice(from, to + 1), error: null, count: ROWS.length })
        }
    }
    return query
}

mock.module('../src/config/supabase.js', {
    namedExports: {
        supabase: { auth: {} },
        createUserClient: () => ({ from: () => builder() }),
        createPublicClient: () => ({ from: () => builder() })
    }
})
mock.module('../src/services/barbershopService.js', {
    namedExports: {
        getBarbershopIdForUser: async () => 'shop-1',
        getBarbershopIdForAuthenticatedUser: async () => 'shop-1'
    }
})

const { listAppointments } = await import('../src/services/schedulingService.js')
after(() => mock.restoreAll())
beforeEach(() => { ranges.length = 0; orderings = [] })

test('sem pagamento: lê o período inteiro em lotes e conta só os não pagos', async () => {
    const result = await listAppointments('t', 'u', '2026-12-01T00:00:00Z', '2026-12-31T00:00:00Z',
        { limit: 500, offset: 0 }, { withCount: true, unpaid: true })

    assert.equal(result.count, 600)
    assert.equal(result.rows.length, 500)
    // Most recent first: the newest unpaid appointment comes first.
    assert.equal(result.rows[0].id, 'a1199')
    assert.ok(result.rows.every((row) => !('payments' in row)))
    assert.ok(ranges.length >= 3, 'lê em lotes até acabar')
})

test('sem pagamento: a página seguinte continua de onde parou', async () => {
    const result = await listAppointments('t', 'u', '2026-12-01T00:00:00Z', '2026-12-31T00:00:00Z',
        { limit: 500, offset: 500 }, { withCount: true, unpaid: true })

    assert.equal(result.count, 600)
    assert.equal(result.rows.length, 100)
    assert.equal(result.rows.at(-1).id, 'a0001')
})

test('sem o filtro, a listagem continua igual (uma página, ordem cronológica)', async () => {
    const result = await listAppointments('t', 'u', '2026-12-01T00:00:00Z', '2026-12-31T00:00:00Z',
        { limit: 500, offset: 0 }, { withCount: true })

    assert.equal(result.rows.length, 500)
    assert.equal(result.count, 1200)
    assert.equal(result.rows[0].id, 'a0000')
    assert.deepEqual(ranges, [[0, 499]])
})
