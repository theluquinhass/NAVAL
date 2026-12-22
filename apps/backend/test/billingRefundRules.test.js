import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WITHDRAWAL_DAYS, firstPaymentRefund, refundOutcome } from '../src/services/billingRules.js'

const paid = (overrides = {}) => ({ id: 'pay_1', status: 'RECEIVED', value: 35, paymentDate: '2026-12-01', dateCreated: '2026-12-01', ...overrides })

test('primeiro pagamento confirmado pode ser devolvido até 7 dias depois', () => {
    assert.equal(WITHDRAWAL_DAYS, 7)
    assert.deepEqual(firstPaymentRefund([paid()], '2026-12-08'), { paymentId: 'pay_1', value: 35, paidOn: '2026-12-01', until: '2026-12-08' })
    assert.equal(firstPaymentRefund([paid()], '2026-12-09'), null)
})

test('conta a partir da data mais tardia entre criação, pagamento e confirmação (a favor do barbeiro)', () => {
    const late = paid({ dateCreated: '2026-11-28', paymentDate: '2026-11-30', confirmedDate: '2026-12-01' })
    assert.equal(firstPaymentRefund([late], '2026-12-08').until, '2026-12-08')
})

test('cartão confirmado e Pix recebido contam; cobrança em aberto não', () => {
    assert.ok(firstPaymentRefund([paid({ status: 'CONFIRMED' })], '2026-12-02'))
    assert.ok(firstPaymentRefund([paid({ status: 'RECEIVED_IN_CASH' })], '2026-12-02'))
    assert.equal(firstPaymentRefund([paid({ status: 'PENDING' })], '2026-12-02'), null)
    assert.equal(firstPaymentRefund([], '2026-12-02'), null)
    assert.equal(firstPaymentRefund(undefined, '2026-12-02'), null)
})

test('só o primeiro pagamento da conta: quem já pagou antes não tem arrependimento de novo', () => {
    const second = paid({ id: 'pay_2', paymentDate: '2026-12-01' })
    const first = paid({ id: 'pay_1', paymentDate: '2026-11-01' })
    assert.equal(firstPaymentRefund([second, first], '2026-12-02'), null)
})

test('pagamento já estornado, em estorno ou contestado não é devolvido de novo', () => {
    for (const status of ['REFUNDED', 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS', 'CHARGEBACK_REQUESTED', 'CHARGEBACK_DISPUTE', 'AWAITING_CHARGEBACK_REVERSAL']) {
        assert.equal(firstPaymentRefund([paid({ status })], '2026-12-02'), null, status)
    }
})

test('cobranças apagadas e em aberto não atrapalham o primeiro pagamento', () => {
    const payments = [paid(), paid({ id: 'pay_open', status: 'PENDING', paymentDate: null }), paid({ id: 'pay_x', deleted: true })]
    assert.equal(firstPaymentRefund(payments, '2026-12-02').paymentId, 'pay_1')
})

test('estorno só está concluído com DONE; em análise enquanto aguarda; falhou se todos foram cancelados', () => {
    assert.equal(refundOutcome([{ status: 'DONE' }]), 'done')
    assert.equal(refundOutcome([{ status: 'CANCELLED' }, { status: 'DONE' }]), 'done')
    for (const status of ['PENDING', 'AWAITING_CRITICAL_ACTION_AUTHORIZATION', 'AWAITING_CUSTOMER_EXTERNAL_AUTHORIZATION']) {
        assert.equal(refundOutcome([{ status }]), 'pending', status)
    }
    assert.equal(refundOutcome([{ status: 'CANCELLED' }, { status: 'PENDING' }]), 'pending')
    // An unknown status is never taken as money returned.
    assert.equal(refundOutcome([{ status: 'SOMETHING_NEW' }]), 'pending')
    assert.equal(refundOutcome([{ status: 'CANCELLED' }]), 'failed')
    assert.equal(refundOutcome([]), 'none')
    assert.equal(refundOutcome(undefined), 'none')
})
