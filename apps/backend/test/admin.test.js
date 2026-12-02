import { after, before, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const SHOP_1 = 'aaaaaaaa-0000-4000-8000-000000000001'
const SHOP_2 = 'bbbbbbbb-0000-4000-8000-000000000002'

let adminDbState
let supabaseGetUserResult = { data: { user: null }, error: new Error('not set') }
const dbWrites = []
const dbReads = []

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
                _patch: null,
                select(columns) { dbReads.push({ table, select: columns }); return this },
                eq(col, val) { this._filters[col] = val; return this },
                order(column) { dbReads.push({ table, order: column }); return this },
                limit() { return this },
                update(patch) { this._patch = patch; return this },
                insert(row) {
                    dbWrites.push({ op: 'insert', table, row })
                    return { error: null }
                },
                async maybeSingle() {
                    const rows = adminDbState[table] ?? []
                    const filters = this._filters
                    const row = rows.find(r => Object.entries(filters).every(([k, v]) => r[k] === v))
                    return { data: row ?? null, error: null }
                },
                then(resolve) {
                    if (this._patch) {
                        dbWrites.push({ op: 'update', table, patch: this._patch, filters: this._filters })
                        const filters = this._filters
                        const updated = (adminDbState[table] ?? []).filter(r => Object.entries(filters).every(([k, v]) => r[k] === v))
                        resolve({ data: updated, error: null })
                        return
                    }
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
    { listBarbershops, getBarbershopDetail, listBillingEvents, listAdminEvents, patchBillingStatus, grantTrial },
    { default: adminAuthMiddleware },
    { handleListBarbershops, handleGetBarbershop, handleUpdateBillingStatus, handleGrantTrial }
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

test('listBillingEvents reads received_at (billing_events has no created_at) and keeps the created_at key', async () => {
    adminDbState = { billing_events: billingEventRows }
    dbReads.length = 0
    await listBillingEvents('sub_1')
    const reads = dbReads.filter((read) => read.table === 'billing_events')
    const columns = reads.find((read) => read.select).select
    assert.match(columns, /created_at:received_at/)
    assert.doesNotMatch(columns.replace('created_at:received_at', ''), /created_at/)
    assert.equal(reads.find((read) => read.order).order, 'received_at')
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

// --- patchBillingStatus ---

const subscriptionRows = [
    { barbershop_id: SHOP_1, status: 'pending', current_period_end: null, asaas_subscription_id: 'sub_1' }
]

test('patchBillingStatus records an update write', async () => {
    dbWrites.length = 0
    adminDbState = { barbershops: barbershopRows, billing_events: billingEventRows, billing_subscriptions: subscriptionRows }
    await patchBillingStatus(SHOP_1, 'canceled')
    const update = dbWrites.find(w => w.op === 'update' && w.table === 'billing_subscriptions')
    assert.ok(update, 'should record an update write')
    assert.equal(update.patch.status, 'canceled')
    assert.ok(update.patch.canceled_at)
    assert.equal(update.filters.barbershop_id, SHOP_1)
})

test('patchBillingStatus active on a pending row also grants a paid period, so access really opens', async () => {
    dbWrites.length = 0
    adminDbState = { billing_subscriptions: subscriptionRows, billing_events: [] }
    await patchBillingStatus(SHOP_1, 'active')
    const update = dbWrites.find(w => w.op === 'update')
    assert.equal(update.patch.status, 'active')
    assert.match(update.patch.current_period_end, /^\d{4}-\d{2}-\d{2}$/)
})

test('patchBillingStatus audit event is unique and linked to the subscription', async () => {
    dbWrites.length = 0
    adminDbState = { billing_subscriptions: subscriptionRows, billing_events: [] }
    await patchBillingStatus(SHOP_1, 'exempt')
    await patchBillingStatus(SHOP_1, 'exempt')
    const audits = dbWrites.filter(w => w.op === 'insert' && w.table === 'billing_events').map(w => w.row)
    assert.equal(audits.length, 2)
    assert.notEqual(audits[0].id, audits[1].id)
    assert.equal(audits[0].asaas_subscription_id, 'sub_1')
    assert.equal(audits[0].event, 'ADMIN_STATUS_CHANGED_TO_EXEMPT')
    assert.equal(audits[0].barbershop_id, SHOP_1)
})

test('patchBillingStatus on an unknown barbershop writes nothing and reports not found', async () => {
    dbWrites.length = 0
    adminDbState = { billing_subscriptions: [], billing_events: [] }
    await assert.rejects(patchBillingStatus(SHOP_1, 'active'), { message: 'BARBERSHOP_NOT_FOUND' })
    assert.equal(dbWrites.length, 0)
})

// --- handleUpdateBillingStatus ---

test('handleUpdateBillingStatus returns 400 for invalid uuid', async () => {
    const req = { params: { id: 'not-a-uuid' }, body: { status: 'active' } }
    const res = makeRes()
    await handleUpdateBillingStatus(req, res)
    assert.equal(res._status, 400)
    assert.equal(res._body.code, 'INVALID_ID')
})

test('handleUpdateBillingStatus returns 400 for invalid status', async () => {
    const req = { params: { id: SHOP_1 }, body: { status: 'pending' } }
    const res = makeRes()
    await handleUpdateBillingStatus(req, res)
    assert.equal(res._status, 400)
    assert.equal(res._body.code, 'INVALID_STATUS')
})

test('handleUpdateBillingStatus returns 200 with updated data', async () => {
    dbWrites.length = 0
    adminDbState = { barbershops: barbershopRows, billing_events: billingEventRows, billing_subscriptions: subscriptionRows }
    const req = { params: { id: SHOP_1 }, body: { status: 'exempt' } }
    const res = makeRes()
    await handleUpdateBillingStatus(req, res)
    assert.equal(res._status, 200)
    assert.ok(res._body.barbershop)
    assert.ok(Array.isArray(res._body.events))
})

test('handleUpdateBillingStatus returns 404 without writing when the barbershop does not exist', async () => {
    dbWrites.length = 0
    adminDbState = { barbershops: [], billing_events: [], billing_subscriptions: [] }
    const req = { params: { id: SHOP_1 }, body: { status: 'active' } }
    const res = makeRes()
    await handleUpdateBillingStatus(req, res)
    assert.equal(res._status, 404)
    assert.equal(res._body.code, 'BARBERSHOP_NOT_FOUND')
    assert.equal(dbWrites.length, 0)
})

// --- teste grátis ---

test('grantTrial grava o status trial com o fim do teste e audita com a barbearia', async () => {
    dbWrites.length = 0
    adminDbState = { billing_subscriptions: subscriptionRows, billing_events: [] }
    await grantTrial(SHOP_1, 14)
    const update = dbWrites.find(w => w.op === 'update' && w.table === 'billing_subscriptions')
    assert.equal(update.patch.status, 'trial')
    assert.match(update.patch.current_period_end, /^\d{4}-\d{2}-\d{2}$/)
    assert.equal(update.filters.barbershop_id, SHOP_1)
    const audit = dbWrites.find(w => w.op === 'insert' && w.table === 'billing_events').row
    assert.equal(audit.event, 'ADMIN_TRIAL_GRANTED_14_DAYS')
    assert.equal(audit.barbershop_id, SHOP_1)
})

test('grantTrial recusa assinatura ativa sem gravar nada', async () => {
    dbWrites.length = 0
    adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'active', current_period_end: '2099-01-01' }], billing_events: [] }
    await assert.rejects(grantTrial(SHOP_1, 30), { message: 'TRIAL_NOT_ALLOWED' })
    assert.equal(dbWrites.length, 0)
})

test('listAdminEvents lê os eventos gravados com a barbearia', async () => {
    adminDbState = { billing_events: [{ id: 'admin_1', event: 'ADMIN_TRIAL_GRANTED_30_DAYS', barbershop_id: SHOP_1 }] }
    const events = await listAdminEvents(SHOP_1)
    assert.deepEqual(events.map(e => e.id), ['admin_1'])
})

test('handleGrantTrial valida id e dias', async () => {
    for (const [params, body, code] of [
        [{ id: 'x' }, { days: 30 }, 'INVALID_ID'],
        [{ id: SHOP_1 }, {}, 'INVALID_TRIAL_DAYS'],
        [{ id: SHOP_1 }, { days: 0 }, 'INVALID_TRIAL_DAYS'],
        [{ id: SHOP_1 }, { days: 91 }, 'INVALID_TRIAL_DAYS'],
        [{ id: SHOP_1 }, { days: 7.5 }, 'INVALID_TRIAL_DAYS'],
        [{ id: SHOP_1 }, { days: '30' }, 'INVALID_TRIAL_DAYS']
    ]) {
        const res = makeRes()
        await handleGrantTrial({ params, body }, res)
        assert.equal(res._status, 400, JSON.stringify(body))
        assert.equal(res._body.code, code)
    }
})

test('handleGrantTrial devolve a barbearia atualizada com os eventos do admin', async () => {
    dbWrites.length = 0
    adminDbState = {
        barbershops: barbershopRows,
        billing_subscriptions: subscriptionRows,
        billing_events: [{ id: 'admin_9', event: 'ADMIN_TRIAL_GRANTED_30_DAYS', barbershop_id: SHOP_1, created_at: '2026-12-02T10:00:00Z' }]
    }
    const res = makeRes()
    await handleGrantTrial({ params: { id: SHOP_1 }, body: { days: 30 } }, res)
    assert.equal(res._status, 200)
    assert.ok(res._body.barbershop)
    assert.ok(res._body.events.some(e => e.id === 'admin_9'))
})

test('handleGrantTrial responde 409 para assinatura paga e 404 para barbearia inexistente', async () => {
    adminDbState = { barbershops: barbershopRows, billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'past_due' }], billing_events: [] }
    let res = makeRes()
    await handleGrantTrial({ params: { id: SHOP_1 }, body: { days: 30 } }, res)
    assert.equal(res._status, 409)
    assert.equal(res._body.code, 'TRIAL_NOT_ALLOWED')

    adminDbState = { barbershops: [], billing_subscriptions: [], billing_events: [] }
    res = makeRes()
    await handleGrantTrial({ params: { id: SHOP_1 }, body: { days: 30 } }, res)
    assert.equal(res._status, 404)
})
