import { after, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const ID = '8d8c9f3a-59f0-4d8c-9f0a-112233445566'
const calls = []

mock.module('../src/services/serviceService.js', {
    namedExports: {
        listServices: (...args) => record('listServices', args),
        createService: (...args) => record('createService', args),
        updateService: (...args) => record('updateService', args),
        deleteService: (...args) => record('deleteService', args)
    }
})

let nextError = null
function record(name, args) {
    calls.push({ name, args })
    if (nextError) {
        const error = nextError
        nextError = null
        throw error
    }
    return {}
}

function fakeResponse() {
    return {
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code
            return this
        },
        json(body) {
            this.body = body
            return this
        },
        send() {
            return this
        }
    }
}

after(() => mock.restoreAll())

const { default: controller } = await import('../src/controllers/serviceController.js')

test('rejects invalid ids on update before calling the service', async () => {
    calls.length = 0
    const res = fakeResponse()

    await controller.updateService({
        params: { id: 'not-a-uuid' },
        body: { name: 'Corte', price: 25.5, duration: 30 }
    }, res)

    assert.equal(res.statusCode, 400)
    assert.deepEqual(res.body, { error: 'Identificador inválido.', code: 'INVALID_ID' })
    assert.equal(calls.length, 0)
})

test('rejects invalid ids on delete before calling the service', async () => {
    calls.length = 0
    const res = fakeResponse()

    await controller.deleteService({ params: { id: 'not-a-uuid' } }, res)

    assert.equal(res.statusCode, 400)
    assert.deepEqual(res.body, { error: 'Identificador inválido.', code: 'INVALID_ID' })
    assert.equal(calls.length, 0)
})

test('passes valid ids through to the service', async () => {
    calls.length = 0
    const res = fakeResponse()

    await controller.deleteService({
        params: { id: ID },
        accessToken: 'token-1',
        user: { id: 'user-1' }
    }, res)

    assert.equal(res.statusCode, 204)
    assert.deepEqual(calls, [{ name: 'deleteService', args: [ID, 'token-1', 'user-1'] }])
})

test('deleting a service that has appointments answers 409 with a clear message', async () => {
    calls.length = 0
    nextError = new Error('SERVICE_IN_USE')
    const res = fakeResponse()

    await controller.deleteService({ params: { id: ID }, accessToken: 'token-1', user: { id: 'user-1' } }, res)

    assert.equal(res.statusCode, 409)
    assert.equal(res.body.code, 'SERVICE_IN_USE')
    assert.match(res.body.error, /agendamentos/)
})

test('a database failure is logged with its code but never reaches the response', async (t) => {
    const log = t.mock.method(console, 'error', () => {})
    nextError = new Error('SERVICE_LIST_FAILED', { cause: { code: 'XX000', message: 'detalhe interno' } })
    const res = fakeResponse()

    await controller.getServices({ accessToken: 'token-1', user: { id: 'user-1' } }, res)

    assert.equal(res.statusCode, 500)
    assert.deepEqual(res.body, { error: 'Não foi possível buscar o serviço.', code: 'SERVICE_ACTION_FAILED' })
    assert.deepEqual(log.mock.calls[0].arguments, ['[services] buscar failed', 'SERVICE_LIST_FAILED', 'XX000'])
})
