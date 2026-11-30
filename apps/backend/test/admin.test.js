import { after, before, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const SHOP_1 = 'aaaaaaaa-0000-4000-8000-000000000001'
const SHOP_2 = 'bbbbbbbb-0000-4000-8000-000000000002'

let adminDbState
let supabaseGetUserResult = { data: { user: null }, error: new Error('not set') }

// Must be mocked before any import that transitively requires @supabase/supabase-js
mock.module('../src/config/supabase.js', {
    namedExports: {
        supabase: {
            auth: {
                getUser: async () => supabaseGetUserResult
            }
        },
        createUserClient: () => ({}),
        createPublicClient: () => ({})
    }
})

function makeAdminClient() {
    return {
        from(table) {
            const builder = {
                _filters: {},
                select() { return this },
                eq(col, val) { this._filters[col] = val; return this },
                order() { return this },
                limit() { return this },
                async maybeSingle() {
                    const rows = adminDbState[table] ?? []
                    const filters = this._filters
                    const row = rows.find(r => Object.entries(filters).every(([k, v]) => r[k] === v))
                    return { data: row ?? null, error: null }
                },
                then(resolve) {
                    const rows = adminDbState[table] ?? []
                    const filters = this._filters
                    const result = Object.keys(filters).length
                        ? rows.filter(r => Object.entries(filters).every(([k, v]) => r[k] === v))
                        : [...rows]
                    resolve({ data: result, error: null })
                }
            }
            return builder
        }
    }
}

mock.module('../src/config/supabaseAdmin.js', {
    namedExports: { getAdminClient: () => makeAdminClient() }
})

const [
    { listBarbershops, getBarbershopDetail, listBillingEvents },
    { default: adminAuthMiddleware },
    { handleListBarbershops, handleGetBarbershop }
] = await Promise.all([
    import('../src/services/adminStore.js'),
    import('../src/middlewares/adminAuthMiddleware.js'),
    import('../src/controllers/adminController.js')
])

const barbershopRows = [
    {
        id: SHOP_1, name: 'Barbearia A', slug: 'barbearia-a',
        created_at: '2026-11-01T10:00:00Z', user_id: 'user-1',
        billing_subscriptions: [{
            status: 'active', billing_type: 'CREDIT_CARD',
            current_period_end: '2026-12-01T00:00:00Z', canceled_at: null,
            asaas_subscription_id: 'sub_1', asaas_customer_id: 'cus_1'
        }]
    },
    {
        id: SHOP_2, name: 'Barbearia B', slug: 'barbearia-b',
        created_at: '2026-11-15T10:00:00Z', user_id: 'user-2',
        billing_subscriptions: [{
            status: 'pending', billing_type: null,
            current_period_end: null, canceled_at: null,
            asaas_subscription_id: null, asaas_customer_id: null
        }]
    }
]

const billingEventRows = [
    {
        id: 'evt_1', event: 'PAYMENT_RECEIVED', asaas_payment_id: 'pay_1',
        asaas_subscription_id: 'sub_1', created_at: '2026-11-02T10:00:00Z'
    }
]

before(() => {
    adminDbState = {
        barbershops: barbershopRows,
        billing_events: billingEventRows
    }
})

after(() => mock.restoreAll())

// --- adminStore ---

test('listBarbershops returns all barbershops', async () => {
    const result = await listBarbershops()
    assert.equal(result.length, 2)
})

test('getBarbershopDetail returns barbershop by id', async () => {
    const result = await getBarbershopDetail(SHOP_1)
    assert.equal(result.id, SHOP_1)
    assert.equal(result.name, 'Barbearia A')
})

test('getBarbershopDetail returns null for unknown id', async () => {
    adminDbState = { barbershops: [] }
    const result = await getBarbershopDetail(SHOP_1)
    assert.equal(result, null)
})

test('listBillingEvents returns events for a subscription', async () => {
    adminDbState = { billing_events: billingEventRows }
    const result = await listBillingEvents('sub_1')
    assert.equal(result.length, 1)
    assert.equal(result[0].event, 'PAYMENT_RECEIVED')
})

test('listBillingEvents returns empty array when no events found', async () => {
    adminDbState = { billing_events: [] }
    const result = await listBillingEvents('sub_none')
    assert.deepEqual(result, [])
})

// --- adminAuthMiddleware ---

function makeRes() {
    const res = {}
    res.status = (s) => { res._status = s; return res }
    res.json = (b) => { res._body = b; return res }
    return res
}

test('adminAuthMiddleware calls next() for admin user', async () => {
    supabaseGetUserResult = {
        data: { user: { id: 'u1', email: 'admin@test.com', app_metadata: { role: 'admin' } } },
        error: null
    }
    const req = { accessToken: 'tok' }
    const res = makeRes()
    let called = false
    await adminAuthMiddleware(req, res, () => { called = true })
    assert.ok(called)
})

test('adminAuthMiddleware returns 403 for non-admin user', async () => {
    supabaseGetUserResult = {
        data: { user: { id: 'u2', email: 'user@test.com', app_metadata: {} } },
        error: null
    }
    const req = { accessToken: 'tok' }
    const res = makeRes()
    await adminAuthMiddleware(req, res, () => assert.fail('next() should not be called'))
    assert.equal(res._status, 403)
    assert.equal(res._body.code, 'FORBIDDEN')
})

test('adminAuthMiddleware returns 401 when getUser fails', async () => {
    supabaseGetUserResult = { data: { user: null }, error: new Error('invalid') }
    const req = { accessToken: 'tok' }
    const res = makeRes()
    await adminAuthMiddleware(req, res, () => assert.fail('next() should not be called'))
    assert.equal(res._status, 401)
})

test('adminAuthMiddleware returns 401 when accessToken is missing', async () => {
    const req = {}
    const res = makeRes()
    await adminAuthMiddleware(req, res, () => assert.fail('next() should not be called'))
    assert.equal(res._status, 401)
})

// --- adminController ---

test('handleListBarbershops returns 200 with barbershops array', async () => {
    adminDbState = { barbershops: barbershopRows, billing_events: billingEventRows }
    const req = {}
    const res = makeRes()
    await handleListBarbershops(req, res)
    assert.equal(res._status, 200)
    assert.ok(Array.isArray(res._body.barbershops))
})

test('handleGetBarbershop returns 400 for invalid uuid', async () => {
    const req = { params: { id: 'not-a-uuid' } }
    const res = makeRes()
    await handleGetBarbershop(req, res)
    assert.equal(res._status, 400)
    assert.equal(res._body.code, 'INVALID_ID')
})

test('handleGetBarbershop returns 404 when barbershop not found', async () => {
    adminDbState = { barbershops: [], billing_events: [] }
    const req = { params: { id: SHOP_1 } }
    const res = makeRes()
    await handleGetBarbershop(req, res)
    assert.equal(res._status, 404)
    assert.equal(res._body.code, 'BARBERSHOP_NOT_FOUND')
})

test('handleGetBarbershop returns 200 with barbershop and events', async () => {
    adminDbState = { barbershops: barbershopRows, billing_events: billingEventRows }
    const req = { params: { id: SHOP_1 } }
    const res = makeRes()
    await handleGetBarbershop(req, res)
    assert.equal(res._status, 200)
    assert.equal(res._body.barbershop.id, SHOP_1)
    assert.ok(Array.isArray(res._body.events))
})
