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

// Asaas side of the free days (postpone / drop), recorded instead of called.
const asaasCalls = []
let asaasError = null
let openChargesCanceled = 0
let nextChargeOn = null
let staleCheckoutResult = 'none'
mock.module('../src/services/billingService.js', {
    namedExports: {
        postponeSubscriptionCharges: async (id, days) => {
            if (asaasError) throw asaasError
            asaasCalls.push(['postpone', id, days])
            return { movedPayments: 1, undo: async () => { asaasCalls.push(['undo', id]); return [] } }
        },
        dropUnpaidSubscription: async (id) => {
            if (asaasError) throw asaasError
            asaasCalls.push(['drop', id])
        },
        sendForgivenContractConfirmation: (email) => { asaasCalls.push(['confirm', email]) },
        settleStaleCheckout: async (id, row) => {
            if (row.asaas_checkout_id) asaasCalls.push(['settle', id, row.asaas_checkout_id])
            return staleCheckoutResult
        },
        stopRemoteSubscription: async (id, options = {}) => {
            if (asaasError) throw asaasError
            asaasCalls.push(options.checkoutId ? ['stop', id, options.checkoutId] : ['stop', id])
        },
        forgiveDueCharges: async (id, today) => {
            if (asaasError) throw asaasError
            asaasCalls.push(['forgive', id, /^\d{4}-\d{2}-\d{2}$/.test(today)])
            return { canceled: openChargesCanceled, nextChargeOn: nextChargeOn }
        }
    }
})

function makeAdminClient() {
    return {
        from(table) {
            const builder = {
                _filters: {},
                _patch: null,
                _deleting: false,
                select(columns) { dbReads.push({ table, select: columns }); return this },
                eq(col, val) { this._filters[col] = val; return this },
                is(col, val) { this._filters[col] = val; return this },
                order(column) { dbReads.push({ table, order: column }); return this },
                limit() { return this },
                update(patch) { this._patch = patch; return this },
                delete() { this._deleting = true; return this },
                insert(row) {
                    dbWrites.push({ op: 'insert', table, row })
                    return { error: null }
                },
                async maybeSingle() {
                    const rows = adminDbState[table] ?? []
                    const filters = this._filters
                    const row = rows.find(r => Object.entries(filters).every(([k, v]) => (r[k] ?? null) === v))
                    return { data: row ?? null, error: null }
                },
                then(resolve) {
                    if (this._deleting) {
                        const matches = r => Object.entries(this._filters).every(([k, v]) => r[k] === v)
                        const rows = adminDbState[table] ?? []
                        dbWrites.push({ op: 'delete', table, filters: this._filters })
                        adminDbState = { ...adminDbState, [table]: rows.filter(r => !matches(r)) }
                        resolve({ data: rows.filter(matches), error: null })
                        return
                    }
                    if (this._patch) {
                        dbWrites.push({ op: 'update', table, patch: this._patch, filters: this._filters })
                        const filters = this._filters
                        const updated = (adminDbState[table] ?? []).filter(r => Object.entries(filters).every(([k, v]) => (r[k] ?? null) === v))
                        resolve({ data: updated, error: null })
                        return
                    }
                    const rows = adminDbState[table] ?? []
                    const filters = this._filters
                    const result = Object.keys(filters).length
                        ? rows.filter(r => Object.entries(filters).every(([k, v]) => (r[k] ?? null) === v))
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
    { listBarbershops, getBarbershopDetail, listBillingEvents, listAdminEvents },
    { default: adminAuthMiddleware },
    { handleListBarbershops, handleGetBarbershop, handleUpdateBillingStatus, handleGrantFreeDays, handleRemoveBookingImage },
    { grantFreeDays },
    { changeBillingStatus }
] = await Promise.all([
    import('../src/services/adminStore.js'),
    import('../src/middlewares/adminAuthMiddleware.js'),
    import('../src/controllers/adminController.js'),
    import('../src/services/adminFreeDays.js'),
    import('../src/services/adminStatusChange.js')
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

test('adminAuthMiddleware returns 503 when Supabase Auth is unavailable', async () => {
    supabaseGetUserResult = { data: { user: null }, error: Object.assign(new Error('fetch failed'), { name: 'AuthRetryableFetchError', status: 0 }) }
    const consoleMock = mock.method(console, 'error', () => {})
    const req = { accessToken: 'tok' }
    const res = makeRes()
    try {
        await adminAuthMiddleware(req, res, () => assert.fail('next() should not be called'))
    } finally {
        consoleMock.mock.restore()
    }
    assert.equal(res._status, 503)
    assert.equal(res._body.code, 'AUTH_UNAVAILABLE')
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

// --- changeBillingStatus (admin status override) ---

const subscriptionRows = [
    { barbershop_id: SHOP_1, status: 'pending', current_period_end: null, asaas_subscription_id: 'sub_1' }
]

test('changeBillingStatus records an update write', async () => {
    dbWrites.length = 0
    adminDbState = { barbershops: barbershopRows, billing_events: billingEventRows, billing_subscriptions: subscriptionRows }
    await changeBillingStatus(SHOP_1, 'canceled')
    const update = dbWrites.find(w => w.op === 'update' && w.table === 'billing_subscriptions')
    assert.ok(update, 'should record an update write')
    assert.equal(update.patch.status, 'canceled')
    assert.ok(update.patch.canceled_at)
    assert.equal(update.filters.barbershop_id, SHOP_1)
})

test('changeBillingStatus active on a pending row also grants a paid period, so access really opens', async () => {
    dbWrites.length = 0
    adminDbState = { billing_subscriptions: subscriptionRows, billing_events: [] }
    await changeBillingStatus(SHOP_1, 'active')
    const update = dbWrites.find(w => w.op === 'update')
    assert.equal(update.patch.status, 'active')
    assert.match(update.patch.current_period_end, /^\d{4}-\d{2}-\d{2}$/)
})

test('changeBillingStatus audit event is unique and linked to the subscription', async () => {
    dbWrites.length = 0
    adminDbState = { billing_subscriptions: subscriptionRows, billing_events: [] }
    await changeBillingStatus(SHOP_1, 'exempt')
    await changeBillingStatus(SHOP_1, 'exempt')
    const audits = dbWrites.filter(w => w.op === 'insert' && w.table === 'billing_events').map(w => w.row)
    assert.equal(audits.length, 2)
    assert.notEqual(audits[0].id, audits[1].id)
    assert.equal(audits[0].asaas_subscription_id, 'sub_1')
    assert.equal(audits[0].event, 'ADMIN_STATUS_CHANGED_TO_EXEMPT')
    assert.equal(audits[0].barbershop_id, SHOP_1)
})

test('admin remove só a foto pedida, com registro; repetir responde 404', async () => {
    dbWrites.length = 0
    adminDbState = {
        barbershops: barbershopRows,
        billing_events: [],
        booking_page_images: [{ profile_id: SHOP_1, kind: 'cover' }, { profile_id: SHOP_1, kind: 'logo' }, { profile_id: SHOP_2, kind: 'cover' }]
    }
    const call = async (id, kind) => {
        const res = { status(code) { this.code = code; return this }, json(body) { this.body = body; return this } }
        await handleRemoveBookingImage({ params: { id, kind } }, res)
        return res
    }

    const removed = await call(SHOP_1, 'cover')
    assert.equal(removed.code, 200)
    assert.equal(removed.body.barbershop.id, SHOP_1)
    assert.deepEqual(adminDbState.booking_page_images, [{ profile_id: SHOP_1, kind: 'logo' }, { profile_id: SHOP_2, kind: 'cover' }])
    const audit = dbWrites.find(w => w.op === 'insert').row
    assert.equal(audit.event, 'ADMIN_REMOVED_BOOKING_COVER')
    assert.equal(audit.barbershop_id, SHOP_1)

    const again = await call(SHOP_1, 'cover')
    assert.equal(again.code, 404)
    assert.equal(again.body.code, 'IMAGE_NOT_FOUND')
    assert.equal((await call(SHOP_1, 'outra')).code, 400)
    assert.equal((await call('x', 'cover')).code, 400)
})

test('changeBillingStatus on an unknown barbershop writes nothing and reports not found', async () => {
    dbWrites.length = 0
    adminDbState = { billing_subscriptions: [], billing_events: [] }
    await assert.rejects(changeBillingStatus(SHOP_1, 'active'), { message: 'BARBERSHOP_NOT_FOUND' })
    assert.equal(dbWrites.length, 0)
})

test('Marcar ativa em inadimplente perdoa as cobranças vencidas e libera até a próxima cobrança real', async () => {
    dbWrites.length = 0
    asaasCalls.length = 0
    asaasError = null
    openChargesCanceled = 1
    nextChargeOn = '2027-01-03'
    adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'past_due', current_period_end: '2026-12-03', asaas_subscription_id: 'sub_1' }], billing_events: [] }

    const result = await changeBillingStatus(SHOP_1, 'active')

    assert.deepEqual(result, { canceledCharges: 1 })
    assert.deepEqual(asaasCalls, [['forgive', 'sub_1', true]])
    const patch = dbWrites.find(w => w.op === 'update').patch
    assert.equal(patch.status, 'active')
    // Access goes until the next Asaas charge, which stays and opens the next period.
    assert.equal(patch.current_period_end, '2027-01-03')
    nextChargeOn = null
})

test('Marcar ativa em teste não mexe nas cobranças; em cancelada esquece a assinatura parada', async () => {
    asaasCalls.length = 0
    adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'trial', current_period_end: '2026-12-01', asaas_subscription_id: 'sub_1' }], billing_events: [] }
    await changeBillingStatus(SHOP_1, 'active')
    assert.equal(asaasCalls.length, 0)

    // Canceled/exempt: its subscription no longer charges; keeping the id would
    // make the row look billed (the owner could not subscribe again).
    for (const status of ['canceled', 'exempt']) {
        dbWrites.length = 0
        asaasCalls.length = 0
        adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status, current_period_end: '2026-12-01', asaas_subscription_id: 'sub_1' }], billing_events: [] }
        await changeBillingStatus(SHOP_1, 'active')
        // Already stopped when it got canceled/exempt: no Asaas call needed.
        assert.deepEqual(asaasCalls, [], status)
        assert.equal(dbWrites.find(w => w.op === 'update').patch.asaas_subscription_id, null, status)
    }
})

test('status e dias grátis da mesma barbearia nunca rodam ao mesmo tempo', async () => {
    adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'trial', current_period_end: '2099-01-10', asaas_checkout_id: null }], billing_events: [] }
    const first = grantFreeDays(SHOP_1, 5)
    await assert.rejects(changeBillingStatus(SHOP_1, 'exempt'), { message: 'ADMIN_BILLING_IN_PROGRESS' })
    await first
})

test('Marcar ativa sem assinatura no Asaas não chama o Asaas', async () => {
    dbWrites.length = 0
    asaasCalls.length = 0
    adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'pending', current_period_end: null, asaas_subscription_id: null }], billing_events: [] }
    assert.deepEqual(await changeBillingStatus(SHOP_1, 'active'), { canceledCharges: 0 })
    assert.match(dbWrites.find(w => w.op === 'update').patch.current_period_end, /^\d{4}-\d{2}-\d{2}$/)
    assert.equal(asaasCalls.length, 0)
})

test('Marcar inadimplente não mexe nas cobranças do Asaas', async () => {
    asaasCalls.length = 0
    adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'active', current_period_end: '2099-01-04', asaas_subscription_id: 'sub_1' }], billing_events: [] }
    await changeBillingStatus(SHOP_1, 'past_due')
    assert.equal(asaasCalls.length, 0)
})

test('Marcar ativa: falha no Asaas não grava nada', async () => {
    dbWrites.length = 0
    asaasError = new Error('ADMIN_ACTIVE_ASAAS_FAILED')
    adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'past_due', current_period_end: '2099-01-04', asaas_subscription_id: 'sub_1' }], billing_events: [] }
    await assert.rejects(changeBillingStatus(SHOP_1, 'active'), { message: 'ADMIN_ACTIVE_ASAAS_FAILED' })
    assert.equal(dbWrites.length, 0)
    asaasError = null
})

test('Marcar ativa: assinatura mudou no meio depois de cancelar cobranças avisa ADMIN_ACTIVE_PARTIAL', async () => {
    dbWrites.length = 0
    openChargesCanceled = 1
    const original = [{ barbershop_id: SHOP_1, status: 'past_due', current_period_end: '2099-01-04', asaas_subscription_id: 'sub_1' }]
    let reads = 0
    adminDbState = { billing_events: [] }
    Object.defineProperty(adminDbState, 'billing_subscriptions', {
        configurable: true,
        get() { reads += 1; return reads === 1 ? original : [] }
    })
    await assert.rejects(changeBillingStatus(SHOP_1, 'active'), { message: 'ADMIN_ACTIVE_PARTIAL' })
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

// --- dias grátis ---

function resetFreeDays(subscription) {
    dbWrites.length = 0
    asaasCalls.length = 0
    asaasError = null
    adminDbState = {
        barbershops: barbershopRows,
        billing_subscriptions: [{ barbershop_id: SHOP_1, asaas_checkout_id: null, ...subscription }],
        billing_events: []
    }
}

const subscriptionUpdate = () => dbWrites.find(w => w.op === 'update' && w.table === 'billing_subscriptions')

test('assinante ativo: adia a próxima cobrança no Asaas e o fim do período', async () => {
    resetFreeDays({ status: 'active', current_period_end: '2099-01-10', asaas_subscription_id: 'sub_1' })

    await grantFreeDays(SHOP_1, 30)

    assert.deepEqual(asaasCalls, [['postpone', 'sub_1', 30]])
    assert.deepEqual(subscriptionUpdate().patch, { current_period_end: '2099-02-09' })
    const audit = dbWrites.find(w => w.op === 'insert' && w.table === 'billing_events').row
    assert.equal(audit.event, 'ADMIN_FREE_DAYS_30')
    assert.equal(audit.barbershop_id, SHOP_1)
    assert.equal(audit.asaas_subscription_id, 'sub_1')
})

test('pendente com cobrança aberta vira teste e a cobrança do Asaas é cancelada', async () => {
    resetFreeDays({ status: 'pending', current_period_end: null, asaas_subscription_id: 'sub_1' })

    await grantFreeDays(SHOP_1, 15)

    assert.deepEqual(asaasCalls, [['drop', 'sub_1']])
    const patch = subscriptionUpdate().patch
    assert.equal(patch.status, 'trial')
    assert.equal(patch.asaas_subscription_id, null)
})

test('falha no Asaas não grava nada no NAVAL', async () => {
    resetFreeDays({ status: 'active', current_period_end: '2099-01-10', asaas_subscription_id: 'sub_1' })
    asaasError = new Error('FREE_DAYS_ASAAS_FAILED')

    await assert.rejects(grantFreeDays(SHOP_1, 30), { message: 'FREE_DAYS_ASAAS_FAILED' })
    assert.equal(dbWrites.length, 0)
})

test('assinatura mudou no meio (ex.: webhook): a gravação condicional não sobrescreve', async () => {
    resetFreeDays({ status: 'active', current_period_end: '2099-01-10', asaas_subscription_id: 'sub_1' })
    // The webhook moved the period while Asaas was being called.
    const { planFreeDays } = await import('../src/services/adminStore.js')
    const planned = await planFreeDays(SHOP_1, 30)
    adminDbState.billing_subscriptions = [{ ...adminDbState.billing_subscriptions[0], current_period_end: '2099-02-10' }]
    const { applyFreeDays } = await import('../src/services/adminStore.js')
    await assert.rejects(applyFreeDays(SHOP_1, planned.current, planned.plan, 30), { message: 'FREE_DAYS_ROW_CHANGED' })
    assert.equal(dbWrites.filter(w => w.op === 'insert').length, 0)
})

test('grantFreeDays desfaz o Asaas quando o NAVAL não consegue salvar', async () => {
    resetFreeDays({ status: 'active', current_period_end: '2099-01-10', asaas_subscription_id: 'sub_1' })
    // Row disappears between the read and the save (conditional update hits nothing).
    const original = adminDbState.billing_subscriptions
    let reads = 0
    Object.defineProperty(adminDbState, 'billing_subscriptions', {
        configurable: true,
        get() { reads += 1; return reads === 1 ? original : [] }
    })

    await assert.rejects(grantFreeDays(SHOP_1, 30), { message: 'FREE_DAYS_ROW_CHANGED' })
    assert.deepEqual(asaasCalls, [['postpone', 'sub_1', 30], ['undo', 'sub_1']])
})

test('dois cliques ao mesmo tempo: o segundo é recusado', async () => {
    resetFreeDays({ status: 'trial', current_period_end: '2099-01-10' })
    const first = grantFreeDays(SHOP_1, 30)
    await assert.rejects(grantFreeDays(SHOP_1, 30), { message: 'ADMIN_BILLING_IN_PROGRESS' })
    await first
})

test('isenta, inadimplente ou com cartão sendo cadastrado: recusa sem gravar nada', async () => {
    for (const [subscription, code] of [
        [{ status: 'exempt', current_period_end: null }, 'FREE_DAYS_NOT_ALLOWED'],
        [{ status: 'past_due', current_period_end: '2026-10-01', asaas_subscription_id: 'sub_1' }, 'FREE_DAYS_NOT_ALLOWED'],
        [{ status: 'trial', current_period_end: '2099-01-10', asaas_checkout_id: 'chk_1', asaas_checkout_created_at: new Date().toISOString() }, 'FREE_DAYS_CHECKOUT_OPEN']
    ]) {
        resetFreeDays(subscription)
        await assert.rejects(grantFreeDays(SHOP_1, 30), { message: code })
        assert.equal(dbWrites.length, 0)
        assert.equal(asaasCalls.length, 0)
    }
})

test('listAdminEvents lê os eventos gravados com a barbearia', async () => {
    adminDbState = { billing_events: [{ id: 'admin_1', event: 'ADMIN_FREE_DAYS_30', barbershop_id: SHOP_1 }] }
    const events = await listAdminEvents(SHOP_1)
    assert.deepEqual(events.map(e => e.id), ['admin_1'])
})

test('handleGrantFreeDays valida id e dias (1 a 365)', async () => {
    for (const [params, body, code] of [
        [{ id: 'x' }, { days: 30 }, 'INVALID_ID'],
        [{ id: SHOP_1 }, {}, 'INVALID_FREE_DAYS'],
        [{ id: SHOP_1 }, { days: 0 }, 'INVALID_FREE_DAYS'],
        [{ id: SHOP_1 }, { days: 366 }, 'INVALID_FREE_DAYS'],
        [{ id: SHOP_1 }, { days: 7.5 }, 'INVALID_FREE_DAYS'],
        [{ id: SHOP_1 }, { days: '30' }, 'INVALID_FREE_DAYS']
    ]) {
        const res = makeRes()
        await handleGrantFreeDays({ params, body }, res)
        assert.equal(res._status, 400, JSON.stringify(body))
        assert.equal(res._body.code, code)
    }
})

test('handleGrantFreeDays devolve a barbearia atualizada com os eventos do admin', async () => {
    resetFreeDays({ status: 'trial', current_period_end: '2099-01-10' })
    adminDbState.billing_events = [{ id: 'admin_9', event: 'ADMIN_FREE_DAYS_30', barbershop_id: SHOP_1, created_at: '2026-12-02T10:00:00Z' }]
    const res = makeRes()
    await handleGrantFreeDays({ params: { id: SHOP_1 }, body: { days: 30 } }, res)
    assert.equal(res._status, 200)
    assert.ok(res._body.barbershop)
    assert.ok(res._body.events.some(e => e.id === 'admin_9'))
})

test('handleGrantFreeDays traduz recusa (409), falha do Asaas (502) e barbearia inexistente (404)', async () => {
    resetFreeDays({ status: 'past_due', current_period_end: '2026-10-01' })
    let res = makeRes()
    await handleGrantFreeDays({ params: { id: SHOP_1 }, body: { days: 30 } }, res)
    assert.equal(res._status, 409)
    assert.equal(res._body.code, 'FREE_DAYS_NOT_ALLOWED')

    resetFreeDays({ status: 'active', current_period_end: '2099-01-10', asaas_subscription_id: 'sub_1' })
    asaasError = new Error('FREE_DAYS_ASAAS_FAILED')
    const originalError = console.error
    console.error = () => {}
    try {
        res = makeRes()
        await handleGrantFreeDays({ params: { id: SHOP_1 }, body: { days: 30 } }, res)
    } finally {
        console.error = originalError
    }
    assert.equal(res._status, 502)
    assert.equal(res._body.code, 'FREE_DAYS_ASAAS_FAILED')

    asaasError = null
    adminDbState = { barbershops: [], billing_subscriptions: [], billing_events: [] }
    res = makeRes()
    await handleGrantFreeDays({ params: { id: SHOP_1 }, body: { days: 30 } }, res)
    assert.equal(res._status, 404)
})

test('handleGrantFreeDays explica cobrança vencida (409) e Asaas não configurado (503)', async () => {
    const originalError = console.error
    console.error = () => {}
    try {
        for (const [code, status] of [['FREE_DAYS_OVERDUE', 409], ['FREE_DAYS_ALREADY_PAID', 409], ['BILLING_NOT_CONFIGURED', 503], ['FREE_DAYS_ASAAS_PARTIAL', 500]]) {
            resetFreeDays({ status: 'active', current_period_end: '2099-01-10', asaas_subscription_id: 'sub_1' })
            asaasError = new Error(code)
            const res = makeRes()
            await handleGrantFreeDays({ params: { id: SHOP_1 }, body: { days: 30 } }, res)
            assert.equal(res._status, status, code)
            assert.equal(res._body.code, code)
            assert.equal(dbWrites.length, 0)
        }
    } finally {
        console.error = originalError
        asaasError = null
    }
})

test('handleUpdateBillingStatus devolve quantas cobranças foram canceladas e traduz falhas do Asaas', async () => {
    openChargesCanceled = 2
    adminDbState = {
        barbershops: barbershopRows,
        billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'past_due', current_period_end: '2099-01-04', asaas_subscription_id: 'sub_1' }],
        billing_events: []
    }
    let res = makeRes()
    await handleUpdateBillingStatus({ params: { id: SHOP_1 }, body: { status: 'active' } }, res)
    assert.equal(res._status, 200)
    assert.equal(res._body.canceledCharges, 2)

    const originalError = console.error
    console.error = () => {}
    try {
        for (const [code, status] of [['ADMIN_ACTIVE_ASAAS_FAILED', 502], ['ADMIN_ACTIVE_ASAAS_PARTIAL', 500], ['BILLING_NOT_CONFIGURED', 503]]) {
            asaasError = new Error(code)
            adminDbState.billing_subscriptions = [{ barbershop_id: SHOP_1, status: 'past_due', current_period_end: '2099-01-04', asaas_subscription_id: 'sub_1' }]
            res = makeRes()
            await handleUpdateBillingStatus({ params: { id: SHOP_1 }, body: { status: 'active' } }, res)
            assert.equal(res._status, status, code)
            assert.equal(res._body.code, code)
        }
    } finally {
        console.error = originalError
        asaasError = null
    }
})

test('Marcar ativa nunca encurta um período maior que a próxima cobrança', async () => {
    dbWrites.length = 0
    openChargesCanceled = 0
    nextChargeOn = '2099-01-05'
    adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'past_due', current_period_end: '2099-01-20', asaas_subscription_id: 'sub_1' }], billing_events: [] }
    await changeBillingStatus(SHOP_1, 'active')
    assert.equal(dbWrites.find(w => w.op === 'update').patch.current_period_end, '2099-01-20')
    nextChargeOn = null
})

test('Cancelar assinatura e Marcar isenta param a cobrança no Asaas, como o cancelamento do dono', async () => {
    for (const status of ['canceled', 'exempt']) {
        asaasCalls.length = 0
        adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'active', current_period_end: '2099-01-20', asaas_subscription_id: 'sub_1' }], billing_events: [] }
        await changeBillingStatus(SHOP_1, status)
        assert.deepEqual(asaasCalls, [['stop', 'sub_1']], status)
    }
    // Without an Asaas subscription there is nothing to stop.
    asaasCalls.length = 0
    adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'trial', current_period_end: '2099-01-20', asaas_subscription_id: null }], billing_events: [] }
    await changeBillingStatus(SHOP_1, 'exempt')
    assert.equal(asaasCalls.length, 0)
})

test('falha do Asaas ao parar a assinatura não muda o status', async () => {
    dbWrites.length = 0
    asaasError = new Error('ADMIN_STOP_ASAAS_FAILED')
    adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'active', current_period_end: '2099-01-20', asaas_subscription_id: 'sub_1' }], billing_events: [] }
    await assert.rejects(changeBillingStatus(SHOP_1, 'canceled'), { message: 'ADMIN_STOP_ASAAS_FAILED' })
    assert.equal(dbWrites.length, 0)
    asaasError = null
})

test('a trava vale para o mesmo id em maiúsculas', async () => {
    adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'trial', current_period_end: '2099-01-10', asaas_checkout_id: null }], billing_events: [] }
    const first = grantFreeDays(SHOP_1, 5)
    await assert.rejects(grantFreeDays(SHOP_1.toUpperCase(), 5), { message: 'ADMIN_BILLING_IN_PROGRESS' })
    await first
})

test('releitura que falha depois de salvar responde sucesso pedindo para recarregar (nunca erro de escrita)', async () => {
    resetFreeDays({ status: 'trial', current_period_end: '2099-01-10' })
    // The write works; the follow-up read of barbershops throws.
    Object.defineProperty(adminDbState, 'barbershops', { configurable: true, get() { throw new Error('leitura falhou') } })
    const originalError = console.error
    console.error = () => {}
    try {
        const res = makeRes()
        await handleGrantFreeDays({ params: { id: SHOP_1 }, body: { days: 30 } }, res)
        assert.equal(res._status, 200)
        assert.equal(res._body.reloadRequired, true)
    } finally {
        console.error = originalError
    }
})

test('perdoar a 1ª cobrança de uma pendente confirma o contrato por e-mail (o webhook nunca mandaria)', async () => {
    asaasCalls.length = 0
    openChargesCanceled = 1
    nextChargeOn = '2099-01-04'
    adminDbState = { billing_subscriptions: [{
        barbershop_id: SHOP_1, status: 'pending', current_period_end: null, asaas_subscription_id: 'sub_1',
        asaas_customer_id: 'cus_1', billing_type: 'PIX', plan: 'monthly'
    }], billing_events: [] }

    await changeBillingStatus(SHOP_1, 'active')

    assert.deepEqual(asaasCalls.find(([name]) => name === 'confirm'), ['confirm', {
        customerId: 'cus_1', billingType: 'PIX', plan: 'monthly', nextChargeOn: '2099-01-04'
    }])
    nextChargeOn = null
})

test('sem confirmação para inadimplente (já confirmado antes) nem sem cobrança futura no Asaas', async () => {
    for (const [status, next] of [['past_due', '2099-01-04'], ['pending', null]]) {
        asaasCalls.length = 0
        nextChargeOn = next
        adminDbState = { billing_subscriptions: [{
            barbershop_id: SHOP_1, status, current_period_end: null, asaas_subscription_id: 'sub_1',
            asaas_customer_id: 'cus_1', billing_type: 'PIX', plan: 'monthly'
        }], billing_events: [] }
        await changeBillingStatus(SHOP_1, 'active')
        assert.equal(asaasCalls.some(([name]) => name === 'confirm'), false, status)
    }
    nextChargeOn = null
})

test('falha ao salvar o status não manda a confirmação', async () => {
    asaasCalls.length = 0
    nextChargeOn = '2099-01-04'
    const original = [{ barbershop_id: SHOP_1, status: 'pending', current_period_end: null, asaas_subscription_id: 'sub_1', asaas_customer_id: 'cus_1', billing_type: 'PIX', plan: 'monthly' }]
    let reads = 0
    adminDbState = { billing_events: [] }
    Object.defineProperty(adminDbState, 'billing_subscriptions', { configurable: true, get() { reads += 1; return reads === 1 ? original : [] } })
    openChargesCanceled = 0
    await assert.rejects(changeBillingStatus(SHOP_1, 'active'), { message: 'ADMIN_STATUS_ROW_CHANGED' })
    assert.equal(asaasCalls.some(([name]) => name === 'confirm'), false)
    nextChargeOn = null
})

test('dias grátis com checkout de cartão expirado que foi concluído: liga o cartão e pede para repetir, sem dar os dias', async () => {
    resetFreeDays({ status: 'trial', current_period_end: '2099-01-10', asaas_checkout_id: 'chk_done', asaas_checkout_created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString() })
    staleCheckoutResult = 'linked'

    await assert.rejects(grantFreeDays(SHOP_1, 30), { message: 'FREE_DAYS_CARD_LINKED' })

    assert.deepEqual(asaasCalls, [['settle', SHOP_1, 'chk_done']])
    assert.equal(dbWrites.length, 0)
    staleCheckoutResult = 'none'
})

test('Cancelar/Marcar isenta com checkout de cartão aberto fecham o checkout e esquecem ele', async () => {
    for (const status of ['canceled', 'exempt']) {
        dbWrites.length = 0
        asaasCalls.length = 0
        adminDbState = { billing_subscriptions: [{ barbershop_id: SHOP_1, status: 'trial', current_period_end: '2099-01-10', asaas_subscription_id: null, asaas_checkout_id: 'chk_1' }], billing_events: [] }
        await changeBillingStatus(SHOP_1, status)
        assert.deepEqual(asaasCalls, [['stop', null, 'chk_1']], status)
        const patch = dbWrites.find(w => w.op === 'update').patch
        assert.equal(patch.asaas_checkout_id, null, status)
    }
})

test('dias grátis com checkout abandonado: esquece o checkout e aplica na mesma tentativa', async () => {
    resetFreeDays({ status: 'trial', current_period_end: '2099-01-10', asaas_checkout_id: 'chk_old', asaas_checkout_created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString() })
    staleCheckoutResult = 'cleared'
    // The real settle clears the column; the fresh read sees it null.
    const settled = [{ ...adminDbState.billing_subscriptions[0] }]
    Object.defineProperty(adminDbState, 'billing_subscriptions', {
        configurable: true,
        get() { return asaasCalls.some(([name]) => name === 'settle') ? [{ ...settled[0], asaas_checkout_id: null, asaas_checkout_created_at: null }] : settled }
    })

    await grantFreeDays(SHOP_1, 30)

    assert.ok(dbWrites.some(w => w.op === 'update'))
    staleCheckoutResult = 'none'
})
