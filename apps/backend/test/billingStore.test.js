import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const calls = []
let result = { data: [], error: null }

function query(table) {
    const builder = {
        select(columns) { calls.push(['select', table, columns]); return builder },
        eq(column, value) { calls.push(['eq', column, value]); return builder },
        gte(column, value) { calls.push(['gte', column, value]); return builder },
        lte(column, value) { calls.push(['lte', column, value]); return builder },
        upsert(row, options) { calls.push(['upsert', table, row, options]); return Promise.resolve(result) },
        then(resolve, reject) { return Promise.resolve(result).then(resolve, reject) }
    }
    return builder
}

mock.module('../src/config/supabaseAdmin.js', {
    namedExports: { getAdminClient: () => ({ from: (table) => query(table) }) }
})

const { listTrialsEndingBetween, recordEvent } = await import('../src/services/billingStore.js')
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
