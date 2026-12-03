import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateCustomerPayload } from '../src/validation/customerValidation.js'

test('cliente aceita telefone com parêntese, +55 e sem DDD (o banco completa)', () => {
    for (const phone of ['(84) 99999-1234', '+55 (11) 98765-4321', '98765-4321']) {
        assert.deepEqual(validateCustomerPayload({ name: 'Ana', phone }), { payload: { name: 'Ana', phone } }, phone)
    }
})

test('cliente recusa telefone com caracteres ou quantidade de dígitos inválidos', () => {
    for (const phone of ['abc1234567', '123', ')84 99999-1234', '1234567890123456']) {
        assert.ok(validateCustomerPayload({ name: 'Ana', phone }).error, phone)
    }
})
