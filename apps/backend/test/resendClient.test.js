import { test } from 'node:test'
import assert from 'node:assert/strict'

const { sendEmail } = await import('../src/services/resendClient.js')

const CONFIG = { apiKey: 'key', from: 'NAVAL <x@y>' }
const MESSAGE = { to: 'dono@example.com', subject: 'Assunto', html: '<p>oi</p>', text: 'oi' }

function fakeFetch(requests) {
    return async (url, init) => {
        requests.push({ url, init })
        return { ok: true, json: async () => ({ id: 'email-1' }) }
    }
}

test('envia o Idempotency-Key quando a mensagem traz uma chave', async () => {
    const requests = []
    await sendEmail(CONFIG, { ...MESSAGE, idempotencyKey: 'naval-trial-ending:shop-1:2027-01-07' }, fakeFetch(requests))

    assert.equal(requests[0].init.headers['Idempotency-Key'], 'naval-trial-ending:shop-1:2027-01-07')
    assert.equal(JSON.parse(requests[0].init.body).idempotencyKey, undefined)
})

test('sem chave não envia o Idempotency-Key', async () => {
    const requests = []
    await sendEmail(CONFIG, MESSAGE, fakeFetch(requests))

    assert.equal('Idempotency-Key' in requests[0].init.headers, false)
})
