import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const PROFILE_ID = 'shop-1'
const CUSTOMER_ID = '8d8c9f3a-59f0-4d8c-9f0a-112233445566'

const calls = []
const tokens = []
let result
let lookupError = null

function query() {
    const builder = {
        insert(row) { calls.push(['insert', row]); return builder },
        update(row) { calls.push(['update', row]); return builder },
        select(columns) { calls.push(['select', columns]); return builder },
        eq(column, value) { calls.push(['eq', column, value]); return builder },
        order(column, options) { calls.push(['order', column, options]); return builder },
        limit(count) { calls.push(['limit', count]); return builder },
        single: async () => result,
        maybeSingle: async () => result,
        then(resolve, reject) { return Promise.resolve(result).then(resolve, reject) }
    }
    return builder
}

const supabase = {
    from(table) { calls.push(['from', table]); return query() },
    rpc: async (name, args) => { calls.push(['rpc', name, args]); return result }
}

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

const { createCustomer, updateCustomer, getCustomer, getCustomerAppointments, eraseCustomer } =
    await import('../src/services/customerService.js')
after(() => mock.restoreAll())

beforeEach(() => {
    calls.length = 0
    tokens.length = 0
    result = { data: null, error: null }
    lookupError = null
})

const eqFilters = () => calls.filter(([name]) => name === 'eq').map(([, column, value]) => [column, value])

// ---- createCustomer

test('createCustomer grava com o profile_id do servidor, ignorando o que vier no payload', async () => {
    result = { data: { id: CUSTOMER_ID, name: 'João' }, error: null }

    const customer = await createCustomer('token-1', 'user-1', { name: 'João', phone: '84999991234', profile_id: 'shop-OUTRA' })

    assert.deepEqual(customer, result.data)
    assert.deepEqual(tokens, ['token-1'])
    assert.deepEqual(calls.find(([name]) => name === 'insert')[1], { profile_id: PROFILE_ID, name: 'João', phone: '84999991234' })
})

test('createCustomer traduz telefone repetido em CUSTOMER_DUPLICATE mantendo a causa', async () => {
    const duplicate = { code: '23505', message: 'duplicate key value' }
    result = { data: null, error: duplicate }

    await assert.rejects(
        createCustomer('token-1', 'user-1', { name: 'João', phone: '84999991234' }),
        (error) => error.message === 'CUSTOMER_DUPLICATE' && error.cause === duplicate
    )
})

test('createCustomer devolve CUSTOMER_CREATE_FAILED para qualquer outra falha do banco', async () => {
    const failure = { code: '57014', message: 'timeout' }
    result = { data: null, error: failure }

    await assert.rejects(
        createCustomer('token-1', 'user-1', { name: 'João', phone: '84999991234' }),
        (error) => error.message === 'CUSTOMER_CREATE_FAILED' && error.cause === failure
    )
})

test('sem barbearia cadastrada nada é gravado', async () => {
    lookupError = new Error('BARBERSHOP_NOT_FOUND')

    await assert.rejects(createCustomer('token-1', 'user-1', { name: 'João', phone: '84999991234' }), { message: 'BARBERSHOP_NOT_FOUND' })
    assert.equal(calls.some(([name]) => name === 'insert'), false)
})

// ---- updateCustomer

test('updateCustomer só altera cliente da própria barbearia (id + profile_id)', async () => {
    result = { data: { id: CUSTOMER_ID, name: 'João Novo' }, error: null }

    const customer = await updateCustomer('token-1', 'user-1', CUSTOMER_ID, { name: 'João Novo', phone: '84999991234' })

    assert.deepEqual(customer, result.data)
    assert.deepEqual(calls.find(([name]) => name === 'update')[1], { name: 'João Novo', phone: '84999991234' })
    assert.deepEqual(eqFilters(), [['id', CUSTOMER_ID], ['profile_id', PROFILE_ID]])
})

test('updateCustomer trata cliente de outra barbearia como inexistente', async () => {
    result = { data: null, error: null }

    await assert.rejects(updateCustomer('token-1', 'user-1', CUSTOMER_ID, { name: 'X', phone: '84999991234' }), { message: 'CUSTOMER_NOT_FOUND' })
})

test('updateCustomer traduz telefone repetido e demais falhas mantendo a causa', async () => {
    const duplicate = { code: '23505' }
    result = { data: null, error: duplicate }
    await assert.rejects(
        updateCustomer('token-1', 'user-1', CUSTOMER_ID, { name: 'X', phone: '84999991234' }),
        (error) => error.message === 'CUSTOMER_DUPLICATE' && error.cause === duplicate
    )

    const failure = { code: 'XX000' }
    result = { data: null, error: failure }
    await assert.rejects(
        updateCustomer('token-1', 'user-1', CUSTOMER_ID, { name: 'X', phone: '84999991234' }),
        (error) => error.message === 'CUSTOMER_UPDATE_FAILED' && error.cause === failure
    )
})

// ---- getCustomer

test('getCustomer lê só da própria barbearia e inclui a data de opt-out dos lembretes', async () => {
    result = { data: { id: CUSTOMER_ID, reminders_opt_out_at: null }, error: null }

    assert.deepEqual(await getCustomer('token-1', 'user-1', CUSTOMER_ID), result.data)
    assert.deepEqual(eqFilters(), [['id', CUSTOMER_ID], ['profile_id', PROFILE_ID]])
    assert.match(calls.find(([name]) => name === 'select')[1], /reminders_opt_out_at/)
})

test('getCustomer: cliente inexistente ou de outra barbearia é CUSTOMER_NOT_FOUND; falha de leitura mantém a causa', async () => {
    result = { data: null, error: null }
    await assert.rejects(getCustomer('token-1', 'user-1', CUSTOMER_ID), { message: 'CUSTOMER_NOT_FOUND' })

    const failure = { code: 'XX000' }
    result = { data: null, error: failure }
    await assert.rejects(
        getCustomer('token-1', 'user-1', CUSTOMER_ID),
        (error) => error.message === 'CUSTOMER_READ_FAILED' && error.cause === failure
    )
})

// ---- getCustomerAppointments

test('o histórico filtra por barbearia e cliente, do mais novo ao mais antigo, com no máximo 100', async () => {
    result = { data: [{ id: 'a1' }], error: null }

    assert.deepEqual(await getCustomerAppointments('token-1', 'user-1', CUSTOMER_ID), [{ id: 'a1' }])
    assert.deepEqual(eqFilters(), [['profile_id', PROFILE_ID], ['customer_id', CUSTOMER_ID]])
    assert.deepEqual(calls.find(([name]) => name === 'order'), ['order', 'starts_at', { ascending: false }])
    assert.deepEqual(calls.find(([name]) => name === 'limit'), ['limit', 100])
})

test('o histórico sem agendamentos é uma lista vazia, e falha mantém a causa', async () => {
    result = { data: null, error: null }
    assert.deepEqual(await getCustomerAppointments('token-1', 'user-1', CUSTOMER_ID), [])

    const failure = { code: 'XX000' }
    result = { data: null, error: failure }
    await assert.rejects(
        getCustomerAppointments('token-1', 'user-1', CUSTOMER_ID),
        (error) => error.message === 'CUSTOMER_HISTORY_FAILED' && error.cause === failure
    )
})

// ---- eraseCustomer (LGPD art. 18, VI)

test('eraseCustomer chama a função do banco com o token do dono e o id do cliente', async () => {
    result = { data: null, error: null }

    assert.equal(await eraseCustomer('token-1', CUSTOMER_ID), undefined)
    assert.deepEqual(tokens, ['token-1'])
    assert.deepEqual(calls, [['rpc', 'customers_erase', { p_customer_id: CUSTOMER_ID }]])
})

test('eraseCustomer distingue barbearia inexistente de cliente inexistente (P0002)', async () => {
    const noShop = { code: 'P0002', message: 'BARBERSHOP_NOT_FOUND' }
    result = { data: null, error: noShop }
    await assert.rejects(
        eraseCustomer('token-1', CUSTOMER_ID),
        (error) => error.message === 'BARBERSHOP_NOT_FOUND' && error.cause === noShop
    )

    const noCustomer = { code: 'P0002', message: 'CUSTOMER_NOT_FOUND' }
    result = { data: null, error: noCustomer }
    await assert.rejects(
        eraseCustomer('token-1', CUSTOMER_ID),
        (error) => error.message === 'CUSTOMER_NOT_FOUND' && error.cause === noCustomer
    )
})

test('eraseCustomer: qualquer outra falha vira CUSTOMER_ERASE_FAILED com a causa', async () => {
    const failure = { code: '42501', message: 'permission denied' }
    result = { data: null, error: failure }

    await assert.rejects(
        eraseCustomer('token-1', CUSTOMER_ID),
        (error) => error.message === 'CUSTOMER_ERASE_FAILED' && error.cause === failure
    )
})
