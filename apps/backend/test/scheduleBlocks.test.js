import { after, before, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const BLOCK_ID = '8d8c9f3a-59f0-4d8c-9f0a-112233445566'
const HOUR = 60 * 60 * 1000
const BASE = Date.now()
const tomorrowAt = (hour) => new Date(BASE + 24 * HOUR + hour * HOUR).toISOString()

const calls = []
let result = { data: [], error: null }
// Per-query answers, in call order; falls back to `result` when empty.
const queue = []
const answer = () => Promise.resolve(queue.length ? queue.shift() : result)

function fakeQuery(table) {
    const call = { table, filters: [] }
    calls.push(call)
    const query = {
        select(columns, options) { call.select = columns; call.selectOptions = options; return query },
        insert(row) { call.insert = row; return query },
        delete() { call.delete = true; return query },
        eq(column, value) { call.filters.push(['eq', column, value]); return query },
        lt(column, value) { call.filters.push(['lt', column, value]); return query },
        gt(column, value) { call.filters.push(['gt', column, value]); return query },
        order(column) { call.order = column; return query },
        limit(count) { call.limit = count; return query },
        single() { return answer() },
        then(resolve, reject) { return answer().then(resolve, reject) }
    }
    return query
}

mock.module('../src/config/supabase.js', {
    namedExports: {
        createUserClient: () => ({ from: fakeQuery }),
        createPublicClient: () => ({ from: fakeQuery }),
        supabase: {}
    }
})
mock.module('../src/services/barbershopService.js', {
    namedExports: { getBarbershopIdForAuthenticatedUser: async () => 'shop-1' }
})

let controller
let validateScheduleBlockPayload
before(async () => {
    controller = (await import('../src/controllers/scheduleBlockController.js')).default
    ;({ validateScheduleBlockPayload } = await import('../src/validation/scheduleBlockValidation.js'))
})
after(() => mock.restoreAll())

function reset(next = { data: [], error: null }, ...queued) {
    calls.length = 0
    result = next
    queue.length = 0
    queue.push(...queued)
}

function fakeRes() {
    return {
        statusCode: 200,
        body: undefined,
        status(code) { this.statusCode = code; return this },
        json(body) { this.body = body; return this },
        end() { return this }
    }
}

async function call(handler, req) {
    const res = fakeRes()
    await handler({ accessToken: 'token', user: { id: 'user-1' }, query: {}, params: {}, body: {}, ...req }, res)
    return res
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

test('aceita bloqueio futuro e limpa o motivo', () => {
    const validation = validateScheduleBlockPayload({ startsAt: tomorrowAt(0), endsAt: tomorrowAt(1), reason: '  Almoço  ' })
    assert.equal(validation.error, undefined)
    assert.deepEqual(validation.payload, { startsAt: tomorrowAt(0), endsAt: tomorrowAt(1), reason: 'Almoço' })
})

test('recusa bloqueio inválido com mensagem em português', () => {
    const cases = [
        [{ startsAt: 'amanhã', endsAt: tomorrowAt(1) }, /início e o fim/],
        [{ startsAt: tomorrowAt(1), endsAt: tomorrowAt(1) }, /fim do bloqueio/],
        [{ startsAt: tomorrowAt(0), endsAt: tomorrowAt(32 * 24) }, /31 dias/],
        [{ startsAt: new Date(BASE - 2 * HOUR).toISOString(), endsAt: new Date(BASE - HOUR).toISOString() }, /já passou/],
        [{ startsAt: tomorrowAt(0), endsAt: tomorrowAt(1), reason: 'x'.repeat(81) }, /80 caracteres/],
        [{ startsAt: tomorrowAt(0), endsAt: tomorrowAt(1), profileId: 'outra' }, /não permitido/]
    ]
    for (const [body, message] of cases) {
        assert.match(validateScheduleBlockPayload(body).error ?? '', message, JSON.stringify(body))
    }
})

// ---------------------------------------------------------------------------
// Controller + service
// ---------------------------------------------------------------------------

test('lista os bloqueios que cruzam o período, só da própria barbearia', async () => {
    const blocks = [{ id: BLOCK_ID, starts_at: tomorrowAt(0), ends_at: tomorrowAt(1), reason: 'Almoço' }]
    reset({ data: blocks, error: null })
    const from = '2026-12-15T00:00:00-03:00'
    const to = '2026-12-16T00:00:00-03:00'
    const res = await call(controller.getScheduleBlocks, { query: { from, to } })

    assert.equal(res.statusCode, 200)
    assert.deepEqual(res.body, { blocks })
    assert.deepEqual(calls[0].filters, [['eq', 'profile_id', 'shop-1'], ['lt', 'starts_at', to], ['gt', 'ends_at', from]])
})

test('listagem sem período válido responde 400', async () => {
    reset()
    const res = await call(controller.getScheduleBlocks, { query: { from: 'ontem' } })
    assert.equal(res.statusCode, 400)
    assert.equal(res.body.code, 'VALIDATION_ERROR')
    assert.equal(calls.length, 0)
})

test('cria o bloqueio na barbearia do dono', async () => {
    const created = { id: BLOCK_ID, starts_at: tomorrowAt(0), ends_at: tomorrowAt(1), reason: null }
    reset({ data: created, error: null })
    const res = await call(controller.postScheduleBlock, { body: { startsAt: tomorrowAt(0), endsAt: tomorrowAt(1) } })

    assert.equal(res.statusCode, 201)
    assert.deepEqual(res.body, { block: created })
    assert.deepEqual(calls[0].insert, { profile_id: 'shop-1', starts_at: tomorrowAt(0), ends_at: tomorrowAt(1), reason: null })
})

const CONFLICT = { data: null, error: { code: 'PT409', message: 'Já existe cliente marcado nesse intervalo.' } }

test('bloqueio por cima de cliente marcado diz quem, quando e quantos mais', async () => {
    reset(CONFLICT, CONFLICT, {
        data: [{ customer_name: '  Bia Souza ', starts_at: '2026-12-26T17:00:00.000Z' }],
        count: 3,
        error: null
    })
    const res = await call(controller.postScheduleBlock, { body: { startsAt: tomorrowAt(0), endsAt: tomorrowAt(1) } })

    assert.equal(res.statusCode, 409)
    assert.equal(res.body.code, 'BLOCK_CONFLICT')
    assert.equal(res.body.error, 'Já tem cliente marcado nesse intervalo: Bia Souza, sáb. 26/12 às 14:00 (e mais 2). Cancele ou remarque antes de bloquear.')
    const lookup = calls[1]
    assert.equal(lookup.table, 'appointments')
    assert.deepEqual(lookup.selectOptions, { count: 'exact' })
    assert.equal(lookup.order, 'starts_at')
    assert.equal(lookup.limit, 1)
    const filters = Object.fromEntries(lookup.filters.map(([op, column, value]) => [`${op}:${column}`, value]))
    assert.equal(filters['eq:profile_id'], 'shop-1')
    assert.equal(filters['eq:status'], 'confirmed')
    assert.equal(filters['lt:starts_at'], tomorrowAt(1))
    assert.equal(filters['gt:ends_at'], tomorrowAt(0))
    assert.ok(Date.parse(filters['gt:starts_at']) <= Date.now(), 'só conta quem ainda não começou')
})

test('um só cliente em conflito não fala em "mais"', async () => {
    reset(CONFLICT, CONFLICT, { data: [{ customer_name: 'Rui', starts_at: '2026-12-26T12:30:00.000Z' }], count: 1, error: null })
    const res = await call(controller.postScheduleBlock, { body: { startsAt: tomorrowAt(0), endsAt: tomorrowAt(1) } })

    assert.equal(res.body.error, 'Já tem cliente marcado nesse intervalo: Rui, sáb. 26/12 às 09:30. Cancele ou remarque antes de bloquear.')
})

test('se não achar o cliente em conflito, mantém a mensagem geral', async () => {
    reset(CONFLICT, CONFLICT, { data: null, error: { code: '500', message: 'boom' } })
    const res = await call(controller.postScheduleBlock, { body: { startsAt: tomorrowAt(0), endsAt: tomorrowAt(1) } })

    assert.equal(res.statusCode, 409)
    assert.equal(res.body.code, 'BLOCK_CONFLICT')
    assert.equal(res.body.error, 'Já tem cliente marcado nesse intervalo. Cancele ou remarque o horário antes de bloquear.')
})

test('falha do banco responde 500 genérico e registra o erro', async () => {
    reset({ data: null, error: { code: '42501', message: 'RLS' } })
    const log = mock.method(console, 'error', () => {})
    try {
        const res = await call(controller.postScheduleBlock, { body: { startsAt: tomorrowAt(0), endsAt: tomorrowAt(1) } })
        assert.equal(res.statusCode, 500)
        assert.equal(res.body.code, 'SCHEDULE_BLOCK_FAILED')
        assert.equal(log.mock.callCount(), 1)
    } finally {
        log.mock.restore()
    }
})

test('remove o bloqueio da própria barbearia', async () => {
    reset({ data: [{ id: BLOCK_ID }], error: null })
    const res = await call(controller.deleteScheduleBlock, { params: { id: BLOCK_ID } })

    assert.equal(res.statusCode, 204)
    assert.equal(calls[0].delete, true)
    assert.deepEqual(calls[0].filters, [['eq', 'id', BLOCK_ID], ['eq', 'profile_id', 'shop-1']])
})

test('remover bloqueio inexistente responde 404 e id inválido responde 400', async () => {
    reset({ data: [], error: null })
    const missing = await call(controller.deleteScheduleBlock, { params: { id: BLOCK_ID } })
    assert.equal(missing.statusCode, 404)
    assert.equal(missing.body.code, 'BLOCK_NOT_FOUND')

    reset()
    const invalid = await call(controller.deleteScheduleBlock, { params: { id: 'abc' } })
    assert.equal(invalid.statusCode, 400)
    assert.equal(invalid.body.code, 'INVALID_ID')
    assert.equal(calls.length, 0)
})
