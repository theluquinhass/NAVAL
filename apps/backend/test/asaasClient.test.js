import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAsaasClient } from '../src/services/asaasClient.js'

function fakeFetch(calls, { ok = true, status = 200, body = {} } = {}) {
    return async (url, init) => {
        calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined, token: init.headers.access_token })
        return { ok, status, json: async () => body }
    }
}

test('atualiza o cliente com PUT /customers/{id} enviando só os campos alterados', async () => {
    const calls = []
    const asaas = createAsaasClient({ apiKey: 'key', baseUrl: 'https://asaas.test/v3' }, fakeFetch(calls, { body: { id: 'cus_1' } }))

    await asaas.updateCustomer('cus_1', { name: 'Lucas Caetano', cpfCnpj: '52998224725' })

    assert.deepEqual(calls, [{
        url: 'https://asaas.test/v3/customers/cus_1',
        method: 'PUT',
        body: { name: 'Lucas Caetano', cpfCnpj: '52998224725' },
        token: 'key'
    }])
})

test('erro do Asaas vira ASAAS_REQUEST_FAILED com status e descrição', async () => {
    const asaas = createAsaasClient({ apiKey: 'key', baseUrl: 'https://asaas.test/v3' },
        fakeFetch([], { ok: false, status: 400, body: { errors: [{ description: 'CPF inválido' }] } }))

    await assert.rejects(asaas.updateCustomer('cus_1', { name: 'X' }), (error) => {
        assert.equal(error.message, 'ASAAS_REQUEST_FAILED')
        assert.deepEqual(error.cause, { status: 400, message: 'CPF inválido' })
        return true
    })
})

test('lista as cobranças do cliente e estorna o valor total da cobrança', async () => {
    const calls = []
    const asaas = createAsaasClient({ apiKey: 'key', baseUrl: 'https://asaas.test/v3' }, fakeFetch(calls, { body: { id: 'pay_1' } }))

    await asaas.listCustomerPayments('cus 1')
    await asaas.refundPayment('pay_1')

    assert.deepEqual(calls.map(({ url, method }) => [method, url]), [
        ['GET', 'https://asaas.test/v3/payments?customer=cus%201&limit=100'],
        ['POST', 'https://asaas.test/v3/payments/pay_1/refund']
    ])
    assert.equal(calls[1].body.value, undefined, 'sem value o Asaas estorna o valor total')
})
