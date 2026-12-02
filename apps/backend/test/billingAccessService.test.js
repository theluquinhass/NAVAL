import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

let ownerRows = []

mock.module('../src/config/supabase.js', {
    namedExports: {
        supabase: { auth: {} },
        createUserClient: () => ({ rpc: async () => ({ data: ownerRows, error: null }) }),
        createPublicClient: () => ({})
    }
})

const { getBillingAccess, clearBillingAccessCache } = await import('../src/services/billingAccessService.js')

after(() => mock.restoreAll())
beforeEach(() => clearBillingAccessCache())

test('o acesso do dono traz a data de fim do período, usada pela faixa do teste grátis', async () => {
    ownerRows = [{ status: 'trial', has_access: true, current_period_end: '2027-01-01' }]

    assert.deepEqual(await getBillingAccess('token', 'user-1'),
        { status: 'trial', hasAccess: true, currentPeriodEnd: '2027-01-01' })
})

test('sem barbearia o acesso é nulo', async () => {
    ownerRows = []

    assert.equal(await getBillingAccess('token', 'user-2'), null)
})
