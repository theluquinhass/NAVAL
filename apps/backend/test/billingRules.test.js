import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addOneMonth, nextStateForEvent } from '../src/services/billingRules.js'
import { isValidCnpj, isValidCpf, validateCheckoutPayload, validateWebhookEvent } from '../src/validation/billingValidation.js'

test('addOneMonth respeita o fim do mês', () => {
    assert.equal(addOneMonth('2026-11-29'), '2026-12-29')
    assert.equal(addOneMonth('2026-12-15'), '2027-01-15')
    assert.equal(addOneMonth('2027-01-31'), '2027-02-28')
    assert.equal(addOneMonth('2028-01-31'), '2028-02-29')
})

test('pagamento confirmado ativa a assinatura pendente e define o período pago', () => {
    const row = { status: 'pending', current_period_end: null, billing_type: 'PIX' }
    const event = { event: 'PAYMENT_CONFIRMED', dueDate: '2026-11-29', billingType: 'CREDIT_CARD' }
    assert.deepEqual(nextStateForEvent(row, event), {
        status: 'active', current_period_end: '2026-12-29', billing_type: 'CREDIT_CARD'
    })
})

test('pagamento recebido de assinatura em atraso volta para ativa', () => {
    const row = { status: 'past_due', current_period_end: '2026-11-29', billing_type: 'PIX' }
    const event = { event: 'PAYMENT_RECEIVED', dueDate: '2026-11-29', billingType: 'PIX' }
    assert.deepEqual(nextStateForEvent(row, event), {
        status: 'active', current_period_end: '2026-12-29', billing_type: 'PIX'
    })
})

test('pagamento antigo reentregue não encurta o período já pago', () => {
    const row = { status: 'active', current_period_end: '2027-01-29', billing_type: 'PIX' }
    const event = { event: 'PAYMENT_CONFIRMED', dueDate: '2026-11-29', billingType: 'BOLETO' }
    assert.deepEqual(nextStateForEvent(row, event), {
        status: 'active', current_period_end: '2027-01-29', billing_type: 'PIX'
    })
})

test('pagamento de plano cancelado estende o período mas mantém cancelado', () => {
    const row = { status: 'canceled', current_period_end: '2026-11-29', billing_type: 'PIX' }
    const event = { event: 'PAYMENT_RECEIVED', dueDate: '2026-11-29', billingType: 'PIX' }
    assert.equal(nextStateForEvent(row, event).status, 'canceled')
    assert.equal(nextStateForEvent(row, event).current_period_end, '2026-12-29')
})

test('vencimento só marca atraso em assinatura ativa', () => {
    const overdue = { event: 'PAYMENT_OVERDUE', dueDate: '2026-11-29', billingType: 'PIX' }
    assert.deepEqual(nextStateForEvent({ status: 'active', current_period_end: '2026-11-29' }, overdue), { status: 'past_due' })
    assert.equal(nextStateForEvent({ status: 'pending', current_period_end: null }, overdue), null)
    assert.equal(nextStateForEvent({ status: 'canceled', current_period_end: '2026-11-29' }, overdue), null)
})

test('conta isenta e eventos desconhecidos não mudam nada', () => {
    const paid = { event: 'PAYMENT_CONFIRMED', dueDate: '2026-11-29', billingType: 'PIX' }
    assert.equal(nextStateForEvent({ status: 'exempt', current_period_end: null }, paid), null)
    assert.equal(nextStateForEvent({ status: 'active', current_period_end: '2026-11-29' }, { event: 'PAYMENT_CREATED' }), null)
})

test('CPF e CNPJ conferem dígitos verificadores', () => {
    assert.equal(isValidCpf('52998224725'), true)
    assert.equal(isValidCpf('52998224724'), false)
    assert.equal(isValidCpf('11111111111'), false)
    assert.equal(isValidCnpj('11222333000181'), true)
    assert.equal(isValidCnpj('11222333000180'), false)
    assert.equal(isValidCnpj('00000000000000'), false)
})

test('checkout aceita CPF/CNPJ formatado e normaliza para dígitos', () => {
    assert.deepEqual(validateCheckoutPayload({ cpfCnpj: '529.982.247-25', billingType: 'PIX' }), {
        payload: { cpfCnpj: '52998224725', billingType: 'PIX' }
    })
    assert.deepEqual(validateCheckoutPayload({ cpfCnpj: '11.222.333/0001-81', billingType: 'CREDIT_CARD' }).payload.cpfCnpj, '11222333000181')
})

test('checkout rejeita documento inválido, forma de pagamento e campos extras', () => {
    assert.match(validateCheckoutPayload({ cpfCnpj: '123', billingType: 'PIX' }).error, /CPF ou CNPJ/)
    assert.match(validateCheckoutPayload({ cpfCnpj: '52998224725', billingType: 'BOLETO' }).error, /forma de pagamento/i)
    assert.match(validateCheckoutPayload({ cpfCnpj: '52998224725', billingType: 'PIX', value: 1 }).error, /não permitidos/)
    assert.ok(validateCheckoutPayload(null).error)
})

test('webhook normaliza o evento de pagamento do Asaas', () => {
    const result = validateWebhookEvent({
        id: 'evt_1', event: 'PAYMENT_CONFIRMED',
        payment: { id: 'pay_1', subscription: 'sub_1', dueDate: '2026-11-29', billingType: 'PIX', value: 35 }
    })
    assert.deepEqual(result, {
        event: { id: 'evt_1', event: 'PAYMENT_CONFIRMED', paymentId: 'pay_1', subscriptionId: 'sub_1', dueDate: '2026-11-29', billingType: 'PIX' }
    })
})

test('webhook rejeita corpo sem id ou com data inválida', () => {
    assert.ok(validateWebhookEvent({ event: 'PAYMENT_CONFIRMED' }).error)
    assert.ok(validateWebhookEvent({ id: 'evt', event: 'PAYMENT_CONFIRMED', payment: { id: 'p', subscription: 's', dueDate: '29/11/2026' } }).error)
})

test('webhook sem pagamento (outros eventos) é aceito para ser ignorado', () => {
    assert.deepEqual(validateWebhookEvent({ id: 'evt_2', event: 'SUBSCRIPTION_CREATED' }), {
        event: { id: 'evt_2', event: 'SUBSCRIPTION_CREATED', paymentId: null, subscriptionId: null, dueDate: null, billingType: null }
    })
})
