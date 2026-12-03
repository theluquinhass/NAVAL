import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addOneMonth, adminStatusPatch, paymentSuccessUrl, adminTrialPatch, MAX_TRIAL_DAYS, buildReactivationCheckout, checkoutLinkPatch, missedPaymentEvent, nextStateForEvent } from '../src/services/billingRules.js'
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

const pendingRow = { status: 'pending', current_period_end: null }

test('conciliação acha o pagamento pago que o webhook não entregou', () => {
    const payments = [
        { id: 'pay_1', status: 'CONFIRMED', dueDate: '2026-11-29', billingType: 'CREDIT_CARD' }
    ]
    assert.deepEqual(missedPaymentEvent(pendingRow, 'sub_1', payments), {
        id: 'reconcile:pay_1:PAYMENT_CONFIRMED',
        event: 'PAYMENT_CONFIRMED',
        paymentId: 'pay_1',
        subscriptionId: 'sub_1',
        dueDate: '2026-11-29',
        billingType: 'CREDIT_CARD'
    })
})

test('conciliação trata Pix recebido e dinheiro como recebido e pega o mais recente', () => {
    const payments = [
        { id: 'pay_old', status: 'RECEIVED_IN_CASH', dueDate: '2026-10-29', billingType: 'PIX' },
        { id: 'pay_new', status: 'RECEIVED', dueDate: '2026-11-29', billingType: 'PIX' }
    ]
    const event = missedPaymentEvent(pendingRow, 'sub_1', payments)
    assert.equal(event.paymentId, 'pay_new')
    assert.equal(event.event, 'PAYMENT_RECEIVED')
})

test('conciliação ignora cobrança em aberto, sem vencimento ou que não estende o período pago', () => {
    assert.equal(missedPaymentEvent(pendingRow, 'sub_1', [
        { id: 'pay_1', status: 'PENDING', dueDate: '2026-11-29' },
        { id: 'pay_2', status: 'OVERDUE', dueDate: '2026-10-29' },
        { id: 'pay_3', status: 'CONFIRMED' }
    ]), null)

    // past_due paid until 2026-12-29: the old paid month must not reactivate it.
    const pastDue = { status: 'past_due', current_period_end: '2026-12-29' }
    assert.equal(missedPaymentEvent(pastDue, 'sub_1', [
        { id: 'pay_nov', status: 'CONFIRMED', dueDate: '2026-11-29' },
        { id: 'pay_dec', status: 'OVERDUE', dueDate: '2026-12-29' }
    ]), null)
    assert.equal(missedPaymentEvent(pastDue, 'sub_1', [
        { id: 'pay_dec', status: 'RECEIVED', dueDate: '2026-12-29' }
    ]).paymentId, 'pay_dec')

    assert.equal(missedPaymentEvent(pendingRow, 'sub_1', null), null)
})

test('checkout de reativação só cadastra o cartão e cobra no fim do período pago', () => {
    const checkout = buildReactivationCheckout({ barbershopId: 'shop-1', firstChargeOn: '2026-12-29', returnUrl: 'https://api.test/billing/return' })
    assert.deepEqual(checkout.billingTypes, ['CREDIT_CARD'])
    assert.deepEqual(checkout.chargeTypes, ['RECURRENT'])
    assert.deepEqual(checkout.subscription, { cycle: 'MONTHLY', nextDueDate: '2026-12-29' })
    assert.equal(checkout.items[0].value, 35)
    assert.ok(checkout.items[0].name.length <= 30)
    assert.match(checkout.items[0].imageBase64, /^iVBORw0KGgo/)
    assert.equal(checkout.externalReference, 'shop-1')
    // Card saved: back to the dashboard. Gave up: back to the billing tab.
    assert.deepEqual(checkout.callback, {
        successUrl: 'https://api.test/billing/return/paid',
        cancelUrl: 'https://api.test/billing/return'
    })
})

test('endereço de retorno após pagar aponta para a rota que leva ao painel', () => {
    assert.equal(paymentSuccessUrl('https://api.test/billing/return'), 'https://api.test/billing/return/paid')
    assert.equal(paymentSuccessUrl(null), null)
})

test('ligar assinatura do checkout reativa e limpa o checkout pendente', () => {
    assert.deepEqual(checkoutLinkPatch({ id: 'sub_1', customer: 'cus_1', billingType: 'CREDIT_CARD' }), {
        status: 'active', asaas_subscription_id: 'sub_1', asaas_customer_id: 'cus_1',
        billing_type: 'CREDIT_CARD', canceled_at: null, asaas_checkout_id: null
    })
    assert.equal(checkoutLinkPatch({ id: 'sub_1', customer: 'cus_1', billingType: 'UNDEFINED' }).billing_type, 'CREDIT_CARD')
})

test('admin marcando ativa garante acesso: sem período pago, libera por um mês a partir de hoje', () => {
    assert.deepEqual(adminStatusPatch({ current_period_end: null }, 'active', '2026-11-30'),
        { status: 'active', current_period_end: '2026-12-30', canceled_at: null })
    assert.deepEqual(adminStatusPatch({ current_period_end: '2026-10-01' }, 'active', '2026-11-30'),
        { status: 'active', current_period_end: '2026-12-30', canceled_at: null })
    // A period still running is kept, never shortened.
    assert.deepEqual(adminStatusPatch({ current_period_end: '2027-01-15' }, 'active', '2026-11-30'),
        { status: 'active', current_period_end: '2027-01-15', canceled_at: null })
})

test('admin cancelando registra a data e os demais status só trocam o status', () => {
    const canceled = adminStatusPatch({ current_period_end: '2026-12-29' }, 'canceled', '2026-11-30', '2026-11-30T12:00:00.000Z')
    assert.deepEqual(canceled, { status: 'canceled', canceled_at: '2026-11-30T12:00:00.000Z' })
    assert.deepEqual(adminStatusPatch({}, 'exempt', '2026-11-30'), { status: 'exempt' })
    assert.deepEqual(adminStatusPatch({}, 'past_due', '2026-11-30'), { status: 'past_due' })
})

test('webhook com vencimento nulo é aceito (evento ignorado não pode travar a fila do Asaas com 400)', () => {
    const result = validateWebhookEvent({ id: 'evt_9', event: 'PAYMENT_DELETED', payment: { id: 'pay_9', subscription: 'sub_9', dueDate: null } })
    assert.equal(result.error, undefined)
    assert.equal(result.event.dueDate, null)
})

test('adminTrialPatch libera o acesso até hoje + dias e limpa o cancelamento', () => {
    assert.deepEqual(adminTrialPatch({ status: 'pending', current_period_end: null }, 30, '2026-12-02'),
        { status: 'trial', current_period_end: '2027-01-01', canceled_at: null })
    assert.deepEqual(adminTrialPatch({ status: 'canceled', current_period_end: '2026-11-01' }, 7, '2026-12-30'),
        { status: 'trial', current_period_end: '2027-01-06', canceled_at: null })
    // Re-granting replaces the trial end, so the admin can shorten or extend it.
    assert.equal(adminTrialPatch({ status: 'trial', current_period_end: '2027-03-01' }, 1, '2026-12-02').current_period_end, '2026-12-03')
    assert.equal(adminTrialPatch({ status: 'exempt' }, MAX_TRIAL_DAYS, '2026-12-02').current_period_end, '2027-03-02')
})

test('adminTrialPatch recusa assinatura paga em andamento', () => {
    assert.throws(() => adminTrialPatch({ status: 'active' }, 30, '2026-12-02'), { message: 'TRIAL_NOT_ALLOWED' })
    assert.throws(() => adminTrialPatch({ status: 'past_due' }, 30, '2026-12-02'), { message: 'TRIAL_NOT_ALLOWED' })
})
