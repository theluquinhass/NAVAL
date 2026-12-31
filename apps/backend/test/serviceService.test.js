import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const PROFILE_ID = 'shop-1'
const SERVICE_ID = '8d8c9f3a-59f0-4d8c-9f0a-112233445566'
const COLUMNS = 'id, name, description, price, duration'

const calls = []
const tokens = []
let result
let lookupError = null

function query() {
    const builder = {
        insert(row) { calls.push(['insert', row]); return builder },
        update(row) { calls.push(['update', row]); return builder },
        delete() { calls.push(['delete']); return builder },
        select(columns) { calls.push(['select', columns]); return builder },
        eq(column, value) { calls.push(['eq', column, value]); return builder },
        order(column) { calls.push(['order', column]); return builder },
        single: async () => result,
        maybeSingle: async () => result,
        then(resolve, reject) { return Promise.resolve(result).then(resolve, reject) }
    }
    return builder
}

const supabase = { from(table) { calls.push(['from', table]); return query() } }

mock.module('../src/config/supabase.js', {
    namedExports: {
        supabase: {},
        createPublicClient: () => ({}),
        createUserClient: (token) => { tokens.push(token); return supabase }
    }
})
mock.module('../src/services/barbershopService.js', {
    namedExports: {
        getBarbershopIdForAuthenticatedUser: async () => {
            if (lookupError) throw lookupError
            return PROFILE_ID
        }
    }
})

const { listServices, createService, updateService, deleteService } = await import('../src/services/serviceService.js')
after(() => mock.restoreAll())

beforeEach(() => {
    calls.length = 0
    tokens.length = 0
    result = { data: null, error: null }
    lookupError = null
})

const eqFilters = () => calls.filter(([name]) => name === 'eq').map(([, column, value]) => [column, value])
const PAYLOAD = { name: 'Corte', description: 'Tesoura e máquina', price: '35.00', duration: 30 }

// ---- listServices

test('listServices lista só os serviços da barbearia do usuário', async () => {
    result = { data: [{ id: SERVICE_ID, name: 'Corte' }], error: null }

    assert.deepEqual(await listServices('token-1', 'user-1'), result.data)
    assert.deepEqual(tokens, ['token-1'])
    assert.deepEqual(calls.find(([name]) => name === 'select'), ['select', COLUMNS])
    assert.deepEqual(eqFilters(), [['profile_id', PROFILE_ID]])
})

test('listServices devolve em ordem de nome, como na página de agendamento', async () => {
    result = { data: [], error: null }

    await listServices('token-1', 'user-1')

    assert.deepEqual(calls.filter(([name]) => name === 'order'), [['order', 'name']])
})

test('listServices falha com SERVICE_LIST_FAILED e guarda a causa do banco para o log', async () => {
    const failure = { code: 'XX000', message: 'detalhe interno' }
    result = { data: null, error: failure }

    await assert.rejects(listServices('token-1', 'user-1'), (error) => error.message === 'SERVICE_LIST_FAILED' && error.cause === failure)
})

test('sem barbearia cadastrada nada é lido', async () => {
    lookupError = new Error('BARBERSHOP_NOT_FOUND')

    await assert.rejects(listServices('token-1', 'user-1'), { message: 'BARBERSHOP_NOT_FOUND' })
    assert.equal(calls.some(([name]) => name === 'from'), false)
})

// ---- createService

test('createService grava com o profile_id do servidor, ignorando o que vier no payload', async () => {
    result = { data: { id: SERVICE_ID, ...PAYLOAD }, error: null }

    const service = await createService({ ...PAYLOAD, profile_id: 'shop-OUTRA' }, 'token-1', 'user-1')

    assert.deepEqual(service, result.data)
    assert.deepEqual(calls.find(([name]) => name === 'insert')[1], { profile_id: PROFILE_ID, ...PAYLOAD })
    assert.deepEqual(calls.find(([name]) => name === 'select'), ['select', COLUMNS])
})

test('createService falha com SERVICE_CREATE_FAILED e guarda a causa do banco para o log', async () => {
    const failure = { code: '23514' }
    result = { data: null, error: failure }

    await assert.rejects(createService(PAYLOAD, 'token-1', 'user-1'), (error) => error.message === 'SERVICE_CREATE_FAILED' && error.cause === failure)
})

// ---- updateService

test('updateService só altera serviço da própria barbearia (id + profile_id) e não troca o dono', async () => {
    result = { data: { id: SERVICE_ID, ...PAYLOAD }, error: null }

    const service = await updateService(SERVICE_ID, { ...PAYLOAD, profile_id: 'shop-OUTRA' }, 'token-1', 'user-1')

    assert.deepEqual(service, result.data)
    assert.deepEqual(calls.find(([name]) => name === 'update')[1], PAYLOAD)
    assert.deepEqual(eqFilters(), [['id', SERVICE_ID], ['profile_id', PROFILE_ID]])
})

test('updateService trata serviço de outra barbearia como inexistente', async () => {
    result = { data: null, error: null }

    await assert.rejects(updateService(SERVICE_ID, PAYLOAD, 'token-1', 'user-1'), { message: 'SERVICE_NOT_FOUND' })
})

test('updateService falha com SERVICE_UPDATE_FAILED e guarda a causa do banco para o log', async () => {
    const failure = { code: '23514' }
    result = { data: null, error: failure }

    await assert.rejects(updateService(SERVICE_ID, PAYLOAD, 'token-1', 'user-1'), (error) => error.message === 'SERVICE_UPDATE_FAILED' && error.cause === failure)
})

// ---- deleteService (os erros de FK estão em serviceDelete.test.js)

test('deleteService só apaga serviço da própria barbearia (id + profile_id) e devolve o id', async () => {
    result = { data: { id: SERVICE_ID }, error: null }

    assert.deepEqual(await deleteService(SERVICE_ID, 'token-1', 'user-1'), { id: SERVICE_ID })
    assert.equal(calls.some(([name]) => name === 'delete'), true)
    assert.deepEqual(eqFilters(), [['id', SERVICE_ID], ['profile_id', PROFILE_ID]])
})

test('deleteService trata serviço de outra barbearia como inexistente', async () => {
    result = { data: null, error: null }

    await assert.rejects(deleteService(SERVICE_ID, 'token-1', 'user-1'), { message: 'SERVICE_NOT_FOUND' })
})
