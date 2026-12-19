import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addMonths, addOneMonth, adminStatusPatch, monthsPaidBy, planIdForCycle, paymentSuccessUrl, adminFreeDaysPlan, buildReactivationCheckout, checkoutLinkPatch, missedPaymentEvent, nextStateForEvent } from '../src/services/billingRules.js'
import { isValidCnpj, isValidCpf, validateCheckoutPayload, validatePlanChangePayload, validateWebhookEvent } from '../src/validation/billingValidation.js'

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

test('cobrança vencida de um período já coberto não marca atraso (caso Barbearia do Daniel)', () => {
    // Liberada pelo admin até 04/01 enquanto a 1ª cobrança (04/12) ficou aberta no Asaas.
    const covered = { event: 'PAYMENT_OVERDUE', dueDate: '2026-12-04', billingType: 'PIX' }
    assert.equal(nextStateForEvent({ status: 'active', current_period_end: '2027-01-04' }, covered), null)
    // A cobrança que abre o próximo período (vence no fim do período, ou depois) continua marcando.
    assert.deepEqual(nextStateForEvent({ status: 'active', current_period_end: '2027-01-04' }, { ...covered, dueDate: '2027-01-04' }), { status: 'past_due' })
    // Sem vencimento no evento, o comportamento antigo vale (marca atraso).
    assert.deepEqual(nextStateForEvent({ status: 'active', current_period_end: '2027-01-04' }, { event: 'PAYMENT_OVERDUE' }), { status: 'past_due' })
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
        payload: { cpfCnpj: '52998224725', billingType: 'PIX', plan: 'monthly' }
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
        event: { id: 'evt_1', event: 'PAYMENT_CONFIRMED', paymentId: 'pay_1', subscriptionId: 'sub_1', dueDate: '2026-11-29', billingType: 'PIX', value: 35 }
    })
})

test('webhook e reconciliação aceitam o id de cobrança novo do Asaas (pay_<célula>_...)', () => {
    // Asaas changelog (nov/2026): payment ids may carry a numeric cell segment
    // after an underscore; both formats coexist and must stay opaque.
    for (const paymentId of ['pay_a1B2c3D4e5F6g7H8', 'pay_1_a1B2c3D4e5F6g7', 'pay_0_a1B2c3D4e5F6g7']) {
        const result = validateWebhookEvent({
            id: 'evt_1', event: 'PAYMENT_RECEIVED',
            payment: { id: paymentId, subscription: 'sub_1', dueDate: '2026-12-19', billingType: 'PIX', value: 35 }
        })
        assert.equal(result.error, undefined)
        assert.equal(result.event.paymentId, paymentId)

        const missed = missedPaymentEvent({ current_period_end: '2026-12-01' }, 'sub_1', [
            { id: paymentId, status: 'RECEIVED', dueDate: '2026-12-19', billingType: 'PIX', value: 35 }
        ])
        assert.equal(missed.paymentId, paymentId)
        assert.equal(missed.id, `reconcile:${paymentId}:PAYMENT_RECEIVED`)
    }
})

test('webhook rejeita corpo sem id ou com data inválida', () => {
    assert.ok(validateWebhookEvent({ event: 'PAYMENT_CONFIRMED' }).error)
    assert.ok(validateWebhookEvent({ id: 'evt', event: 'PAYMENT_CONFIRMED', payment: { id: 'p', subscription: 's', dueDate: '29/11/2026' } }).error)
})

test('webhook sem pagamento (outros eventos) é aceito para ser ignorado', () => {
    assert.deepEqual(validateWebhookEvent({ id: 'evt_2', event: 'SUBSCRIPTION_CREATED' }), {
        event: { id: 'evt_2', event: 'SUBSCRIPTION_CREATED', paymentId: null, subscriptionId: null, dueDate: null, billingType: null, value: null }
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
        billingType: 'CREDIT_CARD',
        value: null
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
        billing_type: 'CREDIT_CARD', canceled_at: null, asaas_checkout_id: null, asaas_checkout_created_at: null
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

test('dias grátis: assinante ativo adia o período e a cobrança no Asaas', () => {
    assert.deepEqual(adminFreeDaysPlan({ status: 'active', current_period_end: '2027-01-10', asaas_subscription_id: 'sub_1' }, 30, '2026-12-08'),
        { patch: { current_period_end: '2027-02-09' }, postponeCharges: true, dropSubscription: false })
    // Marked active by the admin, with no Asaas subscription: only the period moves.
    assert.equal(adminFreeDaysPlan({ status: 'active', current_period_end: '2027-01-10' }, 30, '2026-12-08').postponeCharges, false)
})

test('dias grátis: teste em andamento e cancelada com acesso somam ao fim atual', () => {
    assert.deepEqual(adminFreeDaysPlan({ status: 'trial', current_period_end: '2026-12-20' }, 30, '2026-12-08').patch,
        { current_period_end: '2027-01-19' })
    // Last trial day is still a free day.
    assert.equal(adminFreeDaysPlan({ status: 'trial', current_period_end: '2026-12-08' }, 1, '2026-12-08').patch.current_period_end, '2026-12-09')
    assert.deepEqual(adminFreeDaysPlan({ status: 'canceled', current_period_end: '2026-12-20' }, 10, '2026-12-08').patch,
        { current_period_end: '2026-12-30' })
})

test('dias grátis: sem acesso vira teste de N dias a partir de hoje', () => {
    const expected = { status: 'trial', current_period_end: '2027-01-06', canceled_at: null }
    assert.deepEqual(adminFreeDaysPlan({ status: 'trial', current_period_end: '2026-12-01' }, 30, '2026-12-08').patch, expected)
    assert.deepEqual(adminFreeDaysPlan({ status: 'canceled', current_period_end: '2026-12-08' }, 30, '2026-12-08').patch, expected)
    assert.deepEqual(adminFreeDaysPlan({ status: 'pending', current_period_end: null }, 30, '2026-12-08'),
        { patch: expected, postponeCharges: false, dropSubscription: false })
    // Any Asaas subscription still attached is dropped with the trial.
    assert.equal(adminFreeDaysPlan({ status: 'canceled', current_period_end: '2026-12-01', asaas_subscription_id: 'sub_1' }, 5, '2026-12-08').dropSubscription, true)
    assert.equal(adminFreeDaysPlan({ status: 'active', current_period_end: null, asaas_subscription_id: 'sub_1' }, 5, '2026-12-08').dropSubscription, true)
    // Pending with an open Asaas charge: the charge is dropped with the trial.
    assert.deepEqual(adminFreeDaysPlan({ status: 'pending', current_period_end: null, asaas_subscription_id: 'sub_1' }, 1, '2026-12-08'),
        { patch: { status: 'trial', current_period_end: '2026-12-08', canceled_at: null, asaas_subscription_id: null }, postponeCharges: false, dropSubscription: true })
})

test('dias grátis: recusa isenta, inadimplente e cartão sendo cadastrado', () => {
    assert.throws(() => adminFreeDaysPlan({ status: 'exempt' }, 30, '2026-12-08'), { message: 'FREE_DAYS_NOT_ALLOWED' })
    assert.throws(() => adminFreeDaysPlan({ status: 'past_due', current_period_end: '2026-12-01' }, 30, '2026-12-08'), { message: 'FREE_DAYS_NOT_ALLOWED' })
    assert.throws(() => adminFreeDaysPlan({ status: 'trial', current_period_end: '2026-12-20', asaas_checkout_id: 'chk_1', asaas_checkout_created_at: new Date().toISOString() }, 30, '2026-12-08'),
        { message: 'FREE_DAYS_CHECKOUT_OPEN' })
    // An abandoned checkout (older than its 60 minutes) no longer blocks.
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
    assert.equal(adminFreeDaysPlan({ status: 'trial', current_period_end: '2026-12-20', asaas_checkout_id: 'chk_1', asaas_checkout_created_at: old }, 30, '2026-12-08').patch.current_period_end, '2027-01-19')
})

test('addMonths soma meses e respeita o fim do mês', () => {
    assert.equal(addMonths('2026-12-10', 6), '2027-06-10')
    assert.equal(addMonths('2026-12-10', 12), '2027-12-10')
    assert.equal(addMonths('2026-08-31', 6), '2027-02-28')
    assert.equal(addMonths('2027-02-28', 12), '2028-02-28')
    assert.equal(addMonths('2026-07-15', 6), '2027-01-15')
})

test('cada pagamento libera os meses do valor pago, com o plano da assinatura como reserva', () => {
    assert.equal(monthsPaidBy({ plan: 'monthly' }, 35), 1)
    assert.equal(monthsPaidBy({ plan: 'monthly' }, 175), 6)
    assert.equal(monthsPaidBy({ plan: 'monthly' }, 315), 12)
    // A monthly charge confirmed after switching to yearly still pays one month.
    assert.equal(monthsPaidBy({ plan: 'yearly' }, 35), 1)
    assert.equal(monthsPaidBy({ plan: 'yearly' }, 299.9), 12)
    assert.equal(monthsPaidBy({ plan: 'semiannual' }, null), 6)
    assert.equal(monthsPaidBy({}, undefined), 1)
})

test('webhook de pagamento semestral e anual estende o acesso pelo período do plano', () => {
    const row = { status: 'pending', current_period_end: null, plan: 'semiannual' }
    const event = { event: 'PAYMENT_RECEIVED', dueDate: '2026-12-10', billingType: 'PIX', value: 175 }
    assert.equal(nextStateForEvent(row, event).current_period_end, '2027-06-10')
    assert.equal(nextStateForEvent({ ...row, plan: 'yearly' }, { ...event, value: 315 }).current_period_end, '2027-12-10')
    assert.equal(nextStateForEvent({ ...row, plan: 'yearly' }, { ...event, value: 35 }).current_period_end, '2027-01-10')
})

test('checkout com cartão usa valor, ciclo e nome do plano', () => {
    const checkout = buildReactivationCheckout({ barbershopId: 'shop', firstChargeOn: '2026-12-29', returnUrl: 'https://api.test/billing/return', plan: 'yearly' })
    assert.equal(checkout.items[0].value, 315)
    assert.equal(checkout.items[0].description, 'Plano anual')
    assert.deepEqual(checkout.subscription, { cycle: 'YEARLY', nextDueDate: '2026-12-29' })
})

test('assinatura criada pelo Checkout grava o plano do ciclo dela', () => {
    assert.equal(planIdForCycle('SEMIANNUALLY'), 'semiannual')
    assert.equal(planIdForCycle('WEEKLY'), null)
    assert.equal(checkoutLinkPatch({ id: 'sub_1', customer: 'cus_1', cycle: 'YEARLY' }).plan, 'yearly')
    assert.equal('plan' in checkoutLinkPatch({ id: 'sub_1', customer: 'cus_1', cycle: 'WEEKLY' }), false)
})

test('checkout aceita só os planos do NAVAL e troca de plano exige um plano válido', () => {
    const base = { cpfCnpj: '529.982.247-25', billingType: 'PIX' }
    assert.equal(validateCheckoutPayload({ ...base, plan: 'semiannual' }).payload.plan, 'semiannual')
    assert.match(validateCheckoutPayload({ ...base, plan: 'weekly' }).error, /plano/)
    assert.deepEqual(validatePlanChangePayload({ plan: 'yearly' }), { plan: 'yearly' })
    assert.match(validatePlanChangePayload({}).error, /plano/)
    assert.match(validatePlanChangePayload({ plan: 'yearly', value: 1 }).error, /não permitidos/)
    assert.match(validatePlanChangePayload(null).error, /plano/)
})

test('estorno ou contestação da cobrança que pagou o período volta o acesso ao vencimento dela', () => {
    const row = { status: 'active', current_period_end: '2027-01-10', plan: 'monthly' }
    for (const name of ['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_CHARGEBACK_DISPUTE']) {
        assert.deepEqual(nextStateForEvent(row, { event: name, dueDate: '2026-12-10', value: 35 }), { status: 'past_due', current_period_end: '2026-12-10' })
    }
    // Plano anual: a cobrança anual estornada leva os 12 meses.
    assert.deepEqual(nextStateForEvent({ status: 'active', current_period_end: '2027-12-10', plan: 'yearly' }, { event: 'PAYMENT_REFUNDED', dueDate: '2026-12-10', value: 315 }),
        { status: 'past_due', current_period_end: '2026-12-10' })
    // Plano cancelado continua cancelado.
    assert.deepEqual(nextStateForEvent({ ...row, status: 'canceled' }, { event: 'PAYMENT_REFUNDED', dueDate: '2026-12-10', value: 35 }),
        { status: 'canceled', current_period_end: '2026-12-10' })
})

test('estorno de uma cobrança antiga não corta o período pago por uma cobrança mais nova', () => {
    const row = { status: 'active', current_period_end: '2027-02-10', plan: 'monthly' }
    assert.equal(nextStateForEvent(row, { event: 'PAYMENT_REFUNDED', dueDate: '2026-12-10', value: 35 }), null)
    // Sem período depois do vencimento, nada a cortar.
    assert.equal(nextStateForEvent({ ...row, current_period_end: '2026-12-10' }, { event: 'PAYMENT_REFUNDED', dueDate: '2026-12-10', value: 35 }), null)
    assert.equal(nextStateForEvent({ status: 'exempt', current_period_end: null }, { event: 'PAYMENT_REFUNDED', dueDate: '2026-12-10', value: 35 }), null)
})

test('assinatura apagada ou inativada no Asaas cancela o plano no NAVAL, com acesso até o fim do período', () => {
    const now = '2026-12-08T12:00:00.000Z'
    for (const name of ['SUBSCRIPTION_DELETED', 'SUBSCRIPTION_INACTIVATED']) {
        assert.deepEqual(nextStateForEvent({ status: 'active', current_period_end: '2027-01-10' }, { event: name }, now), { status: 'canceled', canceled_at: now })
        assert.deepEqual(nextStateForEvent({ status: 'past_due', current_period_end: '2026-12-01' }, { event: name }, now), { status: 'canceled', canceled_at: now })
        assert.equal(nextStateForEvent({ status: 'canceled', current_period_end: '2027-01-10' }, { event: name }, now), null)
        assert.equal(nextStateForEvent({ status: 'trial', current_period_end: '2027-01-10' }, { event: name }, now), null)
    }
})

test('webhook de assinatura lê o id da assinatura do corpo', () => {
    assert.equal(validateWebhookEvent({ id: 'evt_s', event: 'SUBSCRIPTION_DELETED', subscription: { id: 'sub_9' } }).event.subscriptionId, 'sub_9')
    assert.ok(validateWebhookEvent({ id: 'evt_s', event: 'SUBSCRIPTION_DELETED', subscription: { id: 5 } }).error)
})
