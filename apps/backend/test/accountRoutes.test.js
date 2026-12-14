import { after, before, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const calls = []
let behavior = {}

// Blocked owner: export and deletion must still work.
mock.module('../src/services/billingAccessService.js', {
    namedExports: {
        getBillingAccess: async () => ({ status: 'pending', hasAccess: false }),
        getOwnerBillingRow: async () => null,
        clearBillingAccessCache: (userId) => calls.push(['clearBilling', userId])
    }
})

const rpc = async (name) => {
    calls.push(['rpc', name])
    if (behavior[name]) return behavior[name]()
    return { data: name === 'account_export' ? { customers: [] } : null, error: null }
}

mock.module('../src/config/supabase.js', {
    namedExports: {
        supabase: {
            auth: {
                async getUser(token) {
                    if (token === 'valid-token') return { data: { user: { id: 'user-1' } }, error: null }
                    return { data: { user: null }, error: new Error('invalid token') }
                }
            }
        },
        createUserClient: () => ({ rpc }),
        createPublicClient: () => ({})
    }
})

// Route behaviour with nothing published yet; published-version rules are in legal.test.js.
mock.module('../src/config/legal.js', {
    namedExports: {
        LEGAL_DOCUMENT_VERSIONS: Object.freeze({ terms: null, privacy: null }),
        LEGAL_DOCUMENTS: ['terms', 'privacy']
    }
})

mock.module('../src/services/billingService.js', {
    namedExports: {
        postponeSubscriptionCharges: async () => ({ movedPayments: 0, nextDueDate: null }),
        dropUnpaidSubscription: async () => {},
        forgiveDueCharges: async () => ({ canceled: 0, nextChargeOn: null }),
        stopRemoteSubscription: async () => {},
        sendForgivenContractConfirmation: () => {},
        settleStaleCheckout: async () => 'none',
        getBilling: async () => ({}),
        startCheckout: async () => ({}),
        cancelSubscription: async () => ({}),
        changePlan: async () => ({}),
        handleWebhookEvent: async () => ({}),
        fortalezaToday: () => '2026-12-03',
        getRefundEligibility: async () => ({ eligible: false }),
        refundFirstPayment: async () => ({}),
        stopBillingForAccountDeletion: async () => {
            calls.push(['stopBilling'])
            if (behavior.stopBilling) return behavior.stopBilling()
        }
    }
})

let server
let baseUrl
before(async () => {
    const { default: app } = await import('../src/app.js')
    server = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    baseUrl = `http://127.0.0.1:${server.address().port}`
})

beforeEach(() => {
    calls.length = 0
    behavior = {}
})

after(async () => {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    mock.restoreAll()
})

async function request(method, path, body, token = 'valid-token') {
    const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
    })
    const text = await response.text()
    return { status: response.status, body: text ? JSON.parse(text) : null }
}

test('GET /account/export devolve os dados mesmo sem assinatura ativa', async () => {
    const response = await request('GET', '/account/export')

    assert.equal(response.status, 200)
    assert.deepEqual(response.body, { export: { customers: [] } })
    assert.deepEqual(calls, [['rpc', 'account_export']])
})

test('GET /account/export exige login', async () => {
    assert.equal((await request('GET', '/account/export', undefined, 'bad')).status, 401)
})

test('DELETE /account exige a palavra de confirmação', async () => {
    for (const body of [undefined, {}, { confirmation: 'sim' }, { confirmation: 'EXCLUIR', extra: 1 }]) {
        const response = await request('DELETE', '/account', body)
        assert.equal(response.status, 400)
        assert.equal(response.body.code, 'VALIDATION_ERROR')
    }
    assert.equal(calls.length, 0)
})

test('DELETE /account para a cobrança antes de apagar e responde 204', async () => {
    const response = await request('DELETE', '/account', { confirmation: 'excluir' })

    assert.equal(response.status, 204)
    assert.deepEqual(calls, [['stopBilling'], ['rpc', 'account_delete'], ['clearBilling', 'user-1']])
})

test('DELETE /account não apaga nada se o Asaas não parar a cobrança', async () => {
    behavior.stopBilling = () => { throw new Error('ASAAS_REQUEST_FAILED', { cause: { status: 500 } }) }
    const originalError = console.error
    console.error = () => {}
    try {
        const response = await request('DELETE', '/account', { confirmation: 'EXCLUIR' })
        assert.equal(response.status, 503)
        assert.equal(response.body.code, 'BILLING_STOP_FAILED')
    } finally {
        console.error = originalError
    }
    assert.deepEqual(calls, [['stopBilling']])
})

test('DELETE /account responde 500 se o banco falhar', async () => {
    behavior.account_delete = () => ({ data: null, error: { code: 'XX000', message: 'boom' } })
    const originalError = console.error
    console.error = () => {}
    try {
        const response = await request('DELETE', '/account', { confirmation: 'EXCLUIR' })
        assert.equal(response.status, 500)
        assert.equal(response.body.code, 'ACCOUNT_ACTION_FAILED')
    } finally {
        console.error = originalError
    }
})

test('GET /legal/versions é público e, sem documento publicado, não exige aceite', async () => {
    const response = await fetch(`${baseUrl}/legal/versions`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { versions: {} })
})

test('GET /legal/acceptances exige login e, sem documento publicado, não tem pendências', async () => {
    assert.equal((await request('GET', '/legal/acceptances', undefined, 'bad')).status, 401)
    const response = await request('GET', '/legal/acceptances')
    assert.equal(response.status, 200)
    assert.deepEqual(response.body, { required: {}, pending: [] })
})

test('POST /legal/acceptances recusa documento não publicado', async () => {
    const response = await request('POST', '/legal/acceptances', { acceptances: { terms: '2026-12-15' } })
    assert.equal(response.status, 400)
    assert.equal(response.body.code, 'VALIDATION_ERROR')
})

test('DELETE /customers/:id apaga o cliente mesmo sem assinatura ativa (LGPD)', async () => {
    const response = await request('DELETE', '/customers/8d8c9f3a-59f0-4d8c-9f0a-112233445566')
    assert.equal(response.status, 204)
    assert.deepEqual(calls, [['rpc', 'customers_erase']])
})

test('DELETE /customers/:id continua validando o id', async () => {
    const response = await request('DELETE', '/customers/nao-e-uuid')
    assert.equal(response.status, 400)
    assert.equal(calls.length, 0)
})

test('DELETE /notifications/push/subscriptions funciona mesmo sem assinatura ativa (sair da conta bloqueada)', async () => {
    const response = await request('DELETE', '/notifications/push/subscriptions', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc' })
    assert.equal(response.status, 204)
    assert.deepEqual(calls, [['rpc', 'push_unsubscribe']])
})

test('DELETE /account com o Asaas demorando (timeout) avisa que nada foi excluído', async () => {
    behavior.stopBilling = () => { throw new Error('ASAAS_UNAVAILABLE') }
    const originalError = console.error
    console.error = () => {}
    try {
        const response = await request('DELETE', '/account', { confirmation: 'EXCLUIR' })
        assert.equal(response.status, 503)
        assert.equal(response.body.code, 'BILLING_STOP_FAILED')
    } finally {
        console.error = originalError
    }
    assert.equal(calls.some(([, name]) => name === 'account_delete'), false)
})
