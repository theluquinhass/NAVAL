import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const calls = []
let result = { data: [], error: null }

function query(table) {
    const builder = {
        select(columns) { calls.push(['select', table, columns]); return builder },
        update(patch) { calls.push(['update', table, patch]); return builder },
        eq(column, value) { calls.push(['eq', column, value]); return builder },
        is(column, value) { calls.push(['is', column, value]); return builder },
        maybeSingle() { return Promise.resolve(result) },
        gte(column, value) { calls.push(['gte', column, value]); return builder },
        lte(column, value) { calls.push(['lte', column, value]); return builder },
        upsert(row, options) { calls.push(['upsert', table, row, options]); return Promise.resolve(result) },
        then(resolve, reject) { return Promise.resolve(result).then(resolve, reject) }
    }
    return builder
}

mock.module('../src/config/supabaseAdmin.js', {
    namedExports: { getAdminClient: () => ({ from: (table) => query(table), rpc: async (name, args) => { calls.push(['rpc', name, args]); return result } }) }
})

const {
    findSubscriptionByAsaasId,
    findSubscriptionByCheckoutId,
    hasProcessedEvent,
    listTrialsEndingBetween,
    recordEvent,
    recordReferralPayment,
    replaceCheckoutIfUnchanged,
    replaceSubscriptionIfUnchanged,
    reverseReferralPayment,
    updateSubscription,
    updateSubscriptionIfStatus
} = await import('../src/services/billingStore.js')
after(() => mock.restoreAll())

beforeEach(() => {
    calls.length = 0
    result = { data: [], error: null }
})

test('lista só testes grátis com último dia dentro do intervalo', async () => {
    result = { data: [{ barbershop_id: 'shop-1', current_period_end: '2027-01-07' }], error: null }

    const trials = await listTrialsEndingBetween('2027-01-04', '2027-01-07')

    assert.deepEqual(trials, result.data)
    assert.deepEqual(calls, [
        ['select', 'billing_subscriptions', 'barbershop_id, current_period_end'],
        ['eq', 'status', 'trial'],
        ['gte', 'current_period_end', '2027-01-04'],
        ['lte', 'current_period_end', '2027-01-07']
    ])
})

test('falha de leitura vira BILLING_READ_FAILED', async () => {
    result = { data: null, error: { code: 'XX000' } }
    await assert.rejects(listTrialsEndingBetween('2027-01-04', '2027-01-07'), { message: 'BILLING_READ_FAILED' })
})

test('evento com barbearia grava barbershop_id; evento do Asaas não', async () => {
    await recordEvent({ id: 'naval-trial-ending:shop-1:2027-01-07', event: 'NAVAL_TRIAL_ENDING_REMINDER', barbershopId: 'shop-1' })
    await recordEvent({ id: 'evt_1', event: 'PAYMENT_CONFIRMED', paymentId: 'pay_1', subscriptionId: 'sub_1' })

    const [first, second] = calls.filter(([name]) => name === 'upsert')
    assert.equal(first[2].barbershop_id, 'shop-1')
    assert.equal('barbershop_id' in second[2], false)
    assert.deepEqual(first[3], { onConflict: 'id', ignoreDuplicates: true })
})

const FAILURE = { code: 'XX000', message: 'detalhe interno' }
const callNames = (name) => calls.filter(([callName]) => callName === name)

test('lista de testes grátis sem resultado é uma lista vazia', async () => {
    result = { data: null, error: null }
    assert.deepEqual(await listTrialsEndingBetween('2027-01-04', '2027-01-07'), [])
})

// ---- leituras

test('findSubscriptionByAsaasId busca pelo id da assinatura no Asaas e devolve a linha', async () => {
    result = { data: { barbershop_id: 'shop-1', status: 'active' }, error: null }

    assert.deepEqual(await findSubscriptionByAsaasId('sub_1'), result.data)
    assert.deepEqual(callNames('eq'), [['eq', 'asaas_subscription_id', 'sub_1']])
    assert.match(callNames('select')[0][2], /barbershop_id.*status.*plan/)
})

test('findSubscriptionByAsaasId devolve null quando não há assinatura e BILLING_READ_FAILED na falha', async () => {
    result = { data: null, error: null }
    assert.equal(await findSubscriptionByAsaasId('sub_x'), null)

    result = { data: null, error: FAILURE }
    await assert.rejects(findSubscriptionByAsaasId('sub_1'), (error) => error.message === 'BILLING_READ_FAILED' && error.cause === FAILURE)
})

test('findSubscriptionByCheckoutId busca pelo checkout e traz as colunas do checkout', async () => {
    result = { data: { barbershop_id: 'shop-1', asaas_checkout_id: 'chk_1' }, error: null }

    assert.deepEqual(await findSubscriptionByCheckoutId('chk_1'), result.data)
    assert.deepEqual(callNames('eq'), [['eq', 'asaas_checkout_id', 'chk_1']])
    assert.match(callNames('select')[0][2], /asaas_checkout_id, asaas_checkout_created_at$/)

    result = { data: null, error: FAILURE }
    await assert.rejects(findSubscriptionByCheckoutId('chk_1'), { message: 'BILLING_READ_FAILED' })
})

test('hasProcessedEvent diz se o evento já foi gravado (idempotência do webhook)', async () => {
    result = { data: { id: 'evt_1' }, error: null }
    assert.equal(await hasProcessedEvent('evt_1'), true)
    assert.deepEqual(callNames('eq'), [['eq', 'id', 'evt_1']])

    result = { data: null, error: null }
    assert.equal(await hasProcessedEvent('evt_2'), false)

    result = { data: null, error: FAILURE }
    await assert.rejects(hasProcessedEvent('evt_3'), (error) => error.message === 'BILLING_READ_FAILED' && error.cause === FAILURE)
})

// ---- escritas

test('updateSubscription grava o patch só na linha da barbearia', async () => {
    result = { data: null, error: null }

    await updateSubscription('shop-1', { status: 'canceled' })

    assert.deepEqual(callNames('update'), [['update', 'billing_subscriptions', { status: 'canceled' }]])
    assert.deepEqual(callNames('eq'), [['eq', 'barbershop_id', 'shop-1']])
})

test('updateSubscription falha com BILLING_WRITE_FAILED mantendo a causa', async () => {
    result = { data: null, error: FAILURE }

    await assert.rejects(updateSubscription('shop-1', { status: 'active' }), (error) => error.message === 'BILLING_WRITE_FAILED' && error.cause === FAILURE)
})

test('recordEvent falha com BILLING_WRITE_FAILED mantendo a causa', async () => {
    result = { data: null, error: FAILURE }

    await assert.rejects(recordEvent({ id: 'evt_1', event: 'X' }), (error) => error.message === 'BILLING_WRITE_FAILED' && error.cause === FAILURE)
})

// ---- comparar-e-trocar: dois pedidos ao mesmo tempo não podem vencer os dois

test('replaceSubscriptionIfUnchanged só troca se a assinatura ainda for a lida e avisa se alguém trocou antes', async () => {
    result = { data: [{ barbershop_id: 'shop-1' }], error: null }
    assert.equal(await replaceSubscriptionIfUnchanged('shop-1', 'sub_old', { asaas_subscription_id: 'sub_new' }), true)
    assert.deepEqual(callNames('eq'), [['eq', 'barbershop_id', 'shop-1'], ['eq', 'asaas_subscription_id', 'sub_old']])

    result = { data: [], error: null }
    assert.equal(await replaceSubscriptionIfUnchanged('shop-1', 'sub_old', { asaas_subscription_id: 'sub_new' }), false)
})

test('replaceSubscriptionIfUnchanged sem assinatura anterior exige que a coluna ainda esteja nula', async () => {
    result = { data: [{ barbershop_id: 'shop-1' }], error: null }

    assert.equal(await replaceSubscriptionIfUnchanged('shop-1', null, { asaas_subscription_id: 'sub_new' }), true)
    assert.deepEqual(callNames('is'), [['is', 'asaas_subscription_id', null]])
    assert.equal(callNames('eq').some(([, column]) => column === 'asaas_subscription_id'), false)
})

test('replaceSubscriptionIfUnchanged falha com BILLING_WRITE_FAILED e não trata resposta vazia como sucesso', async () => {
    result = { data: null, error: FAILURE }
    await assert.rejects(replaceSubscriptionIfUnchanged('shop-1', 'sub_old', {}), { message: 'BILLING_WRITE_FAILED' })

    result = { data: null, error: null }
    assert.equal(await replaceSubscriptionIfUnchanged('shop-1', 'sub_old', {}), false)
})

test('replaceCheckoutIfUnchanged só troca se o checkout ainda for o lido (ou nenhum, quando null)', async () => {
    result = { data: [{ barbershop_id: 'shop-1' }], error: null }
    assert.equal(await replaceCheckoutIfUnchanged('shop-1', 'chk_old', { asaas_checkout_id: 'chk_new' }), true)
    assert.deepEqual(callNames('eq'), [['eq', 'barbershop_id', 'shop-1'], ['eq', 'asaas_checkout_id', 'chk_old']])

    calls.length = 0
    assert.equal(await replaceCheckoutIfUnchanged('shop-1', null, { asaas_checkout_id: 'chk_new' }), true)
    assert.deepEqual(callNames('is'), [['is', 'asaas_checkout_id', null]])

    result = { data: [], error: null }
    assert.equal(await replaceCheckoutIfUnchanged('shop-1', 'chk_old', {}), false)

    result = { data: null, error: FAILURE }
    await assert.rejects(replaceCheckoutIfUnchanged('shop-1', 'chk_old', {}), { message: 'BILLING_WRITE_FAILED' })
})

test('updateSubscriptionIfStatus só grava se o status ainda for o lido (webhook x consulta de status)', async () => {
    result = { data: [{ barbershop_id: 'shop-1' }], error: null }
    assert.equal(await updateSubscriptionIfStatus('shop-1', 'pending', { status: 'active' }), true)
    assert.deepEqual(callNames('update'), [['update', 'billing_subscriptions', { status: 'active' }]])
    assert.deepEqual(callNames('eq'), [['eq', 'barbershop_id', 'shop-1'], ['eq', 'status', 'pending']])

    result = { data: [], error: null }
    assert.equal(await updateSubscriptionIfStatus('shop-1', 'pending', { status: 'active' }), false)

    result = { data: null, error: FAILURE }
    await assert.rejects(updateSubscriptionIfStatus('shop-1', 'pending', {}), (error) => error.message === 'BILLING_WRITE_FAILED' && error.cause === FAILURE)
})

test('pagamento e estorno de indicação usam as funções do banco', async () => {
    await recordReferralPayment('shop-1', 'pay_1', 35)
    await reverseReferralPayment('pay_1')
    assert.deepEqual(callNames('rpc'), [
        ['rpc', 'referral_record_payment', { p_barbershop_id: 'shop-1', p_payment_id: 'pay_1', p_amount: 35 }],
        ['rpc', 'referral_reverse_payment', { p_payment_id: 'pay_1' }]
    ])

    result = { data: null, error: FAILURE }
    await assert.rejects(recordReferralPayment('shop-1', 'pay_1', 35), { message: 'BILLING_WRITE_FAILED' })
    await assert.rejects(reverseReferralPayment('pay_1'), { message: 'BILLING_WRITE_FAILED' })
})
