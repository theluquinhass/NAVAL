import { test } from 'node:test'
import assert from 'node:assert/strict'
import { netPaidCents, unpaidAppointments } from '../src/services/paymentBalance.js'

test('saldo pago = pagamentos menos estornos, em centavos', () => {
    assert.equal(netPaidCents([]), 0)
    assert.equal(netPaidCents(null), 0)
    assert.equal(netPaidCents([{ amount: '50.00', refunds: [{ amount: '20.00' }] }, { amount: '10.50' }]), 4050)
    assert.equal(netPaidCents([{ amount: '35.00', refunds: [{ amount: '35.00' }] }]), 0)
})

test('lista só agendamentos confirmados sem saldo pago e sem expor os pagamentos', () => {
    const rows = [
        { id: 'a', status: 'confirmed', customer_name: 'Sem pagamento', payments: [] },
        { id: 'b', status: 'confirmed', customer_name: 'Pago', payments: [{ amount: '40.00', refunds: [] }] },
        { id: 'c', status: 'confirmed', customer_name: 'Estornado', payments: [{ amount: '40.00', refunds: [{ amount: '40.00' }] }] },
        { id: 'd', status: 'confirmed', customer_name: 'Parcial estornado', payments: [{ amount: '40.00', refunds: [{ amount: '10.00' }] }] },
        { id: 'e', status: 'cancelled', customer_name: 'Cancelado', payments: [] },
        { id: 'f', status: 'no_show', customer_name: 'Faltou', payments: [] }
    ]

    const result = unpaidAppointments(rows)

    assert.deepEqual(result.map((row) => row.id), ['a', 'c'])
    assert.ok(result.every((row) => !('payments' in row)))
})
