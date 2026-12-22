import { after, before, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const WEBHOOK_TOKEN = 'segredo-do-webhook-com-mais-de-32-caracteres'
const calls = []
let state

const profileQuery = {
    select() { return this },
    eq() { return this },
    order() { return this },
    range() { return this },
    async maybeSingle() { return { data: { id: 'shop-1', name: 'Barbearia' }, error: null } }
}

mock.module('../src/config/supabase.js', {
    namedExports: {
        supabase: {
            auth: {
                async getUser(token) {
                    if (token === 'valid-token') return { data: { user: { id: 'user-1', email: 'dono@example.com' } }, error: null }
                    if (token === 'admin-token') return { data: { user: { id: 'admin-1', app_metadata: { role: 'admin' } } }, error: null }
                    return { data: { user: null }, error: new Error('invalid') }
                }
            }
        },
        createUserClient: () => ({ from: () => profileQuery }),
        createPublicClient: () => ({})
    }
})

mock.module('../src/config/billing.js', {
    namedExports: {
        getAsaasConfig: () => ({ apiKey: 'key', baseUrl: 'https://asaas.test/v3', webhookToken: state.webhookToken }),
        isBillingConfigured: () => true,
        getCheckoutReturnUrl: () => 'https://api.naval.test/billing/return',
        getAppOrigin: () => 'https://app.naval.test'
    }
})

mock.module('../src/services/billingAccessService.js', {
    namedExports: {
        getBillingAccess: async () => state.access,
        getOwnerBillingRow: async () => null,
        clearBillingAccessCache: () => {}
    }
})

function recorded(name) {
    return async (...args) => {
        calls.push([name, ...args])
        if (state.errors[name]) throw state.errors[name]
        return state.results[name]
    }
}

mock.module('../src/services/adminStore.js', {
    namedExports: {
        listBarbershops: async () => [],
        getBarbershopDetail: async () => null,
        listBillingEvents: async () => [],
        listAdminEvents: async () => [],
        planStatusChange: async () => ({}),
        applyStatusChange: async () => {},
        planFreeDays: async () => ({}),
        applyFreeDays: async () => {},
        removeBookingImage: recorded('removeBookingImage')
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
        getBilling: recorded('getBilling'),
        startCheckout: recorded('startCheckout'),
        cancelSubscription: recorded('cancelSubscription'),
        changePlan: recorded('changePlan'),
        stopBillingForAccountDeletion: recorded('stopBillingForAccountDeletion'),
        getRefundEligibility: recorded('getRefundEligibility'),
        refundFirstPayment: recorded('refundFirstPayment'),
        handleWebhookEvent: recorded('handleWebhookEvent'),
        fortalezaToday: () => '2026-11-29'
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

after(async () => {
    await new Promise((resolve) => server.close(resolve))
    mock.restoreAll()
})

beforeEach(() => {
    calls.length = 0
    state = {
        access: { status: 'active', hasAccess: true },
        webhookToken: WEBHOOK_TOKEN,
        errors: {},
        results: {
            getBilling: { status: 'pending', hasAccess: false, price: '35.00', invoiceUrl: null },
            startCheckout: { checkoutUrl: 'https://asaas.test/i/pay_1' },
            cancelSubscription: { status: 'canceled', hasAccess: true },
            handleWebhookEvent: { duplicate: false, applied: true }
        }
    }
})

function request(path, { method = 'GET', body, headers = {} } = {}) {
    return fetch(`${baseUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body)
    })
}

const AUTH = { Authorization: 'Bearer valid-token' }

test('dono bloqueado recebe 402 no painel mas ainda vê perfil e assinatura', async () => {
    state.access = { status: 'pending', hasAccess: false }

    const blocked = await request('/services', { headers: AUTH })
    assert.equal(blocked.status, 402)
    assert.equal((await blocked.json()).code, 'SUBSCRIPTION_REQUIRED')

    const reminder = await request('/profile/return-reminder', { headers: AUTH })
    assert.equal(reminder.status, 402)

    const profile = await request('/profile', { headers: AUTH })
    assert.equal(profile.status, 200)
    assert.deepEqual((await profile.json()).billing, { status: 'pending', hasAccess: false })

    const billing = await request('/billing', { headers: AUTH })
    assert.equal(billing.status, 200)
    assert.equal((await billing.json()).billing.price, '35.00')
})

test('checkout valida CPF/CNPJ antes de chamar o serviço', async () => {
    const response = await request('/billing/checkout', { method: 'POST', headers: AUTH, body: { cpfCnpj: '123', billingType: 'PIX' } })
    assert.equal(response.status, 400)
    assert.equal(calls.length, 0)
})

test('checkout devolve o link de pagamento com o usuário autenticado', async () => {
    const response = await request('/billing/checkout', {
        method: 'POST', headers: AUTH, body: { cpfCnpj: '529.982.247-25', billingType: 'CREDIT_CARD' }
    })
    assert.equal(response.status, 201)
    assert.deepEqual(await response.json(), { checkoutUrl: 'https://asaas.test/i/pay_1' })
    const [, token, user, payload] = calls[0]
    assert.equal(token, 'valid-token')
    assert.equal(user.id, 'user-1')
    assert.deepEqual(payload, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD', plan: 'monthly' })
})

test('checkout traduz assinatura já ativa e dados recusados pelo Asaas', async () => {
    state.errors.startCheckout = new Error('ALREADY_SUBSCRIBED')
    let response = await request('/billing/checkout', { method: 'POST', headers: AUTH, body: { cpfCnpj: '52998224725', billingType: 'PIX' } })
    assert.equal(response.status, 409)

    state.errors.startCheckout = new Error('PAYMENT_DATA_REJECTED', { cause: { status: 400, message: 'CPF inválido' } })
    response = await request('/billing/checkout', { method: 'POST', headers: AUTH, body: { cpfCnpj: '52998224725', billingType: 'PIX' } })
    assert.equal(response.status, 422)
    assert.equal((await response.json()).code, 'PAYMENT_DATA_REJECTED')

    // Other refusals (plan change, cancel...) do not ask to check the CPF.
    const originalError = console.error
    console.error = () => {}
    try {
        state.errors.startCheckout = new Error('ASAAS_REQUEST_FAILED', { cause: { status: 400, message: 'ciclo inválido' } })
        response = await request('/billing/checkout', { method: 'POST', headers: AUTH, body: { cpfCnpj: '52998224725', billingType: 'PIX' } })
        const body = await response.json()
        assert.equal(body.code, 'PAYMENT_REJECTED')
        assert.doesNotMatch(body.error, /CPF/)
    } finally {
        console.error = originalError
    }
})

test('reativação com cartão sem URL pública configurada explica o que falta', async () => {
    state.errors.startCheckout = new Error('CARD_CHECKOUT_NOT_CONFIGURED')
    const response = await request('/billing/checkout', { method: 'POST', headers: AUTH, body: { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD' } })
    assert.equal(response.status, 503)
    assert.equal((await response.json()).code, 'CARD_CHECKOUT_NOT_CONFIGURED')
})

test('retorno do Checkout é público e leva para a aba de assinatura do app', async () => {
    const response = await fetch(`${baseUrl}/billing/return?foo=https://evil.test`, { redirect: 'manual' })
    assert.equal(response.status, 302)
    assert.equal(response.headers.get('location'), 'https://app.naval.test/dashboard/settings?tab=billing')
    assert.equal(calls.length, 0)
})

test('retorno de pagamento confirmado é público e leva para o painel', async () => {
    const response = await fetch(`${baseUrl}/billing/return/paid?next=https://evil.test`, { redirect: 'manual' })
    assert.equal(response.status, 302)
    assert.equal(response.headers.get('location'), 'https://app.naval.test/dashboard')
    assert.equal(calls.length, 0)
})

test('cancelamento devolve o novo status', async () => {
    const response = await request('/billing/cancel', { method: 'POST', headers: AUTH })
    assert.equal(response.status, 200)
    assert.equal((await response.json()).billing.status, 'canceled')

    state.errors.cancelSubscription = new Error('NOTHING_TO_CANCEL')
    assert.equal((await request('/billing/cancel', { method: 'POST', headers: AUTH })).status, 409)
})

test('rotas de assinatura exigem login', async () => {
    assert.equal((await request('/billing')).status, 401)
    assert.equal((await request('/billing/cancel', { method: 'POST' })).status, 401)
})

const EVENT = {
    id: 'evt_1', event: 'PAYMENT_CONFIRMED',
    payment: { id: 'pay_1', subscription: 'sub_1', dueDate: '2026-11-29', billingType: 'PIX' }
}

test('webhook sem token ou com token errado é recusado sem processar', async () => {
    assert.equal((await request('/webhooks/asaas', { method: 'POST', body: EVENT })).status, 401)
    const wrong = await request('/webhooks/asaas', { method: 'POST', body: EVENT, headers: { 'asaas-access-token': 'errado' } })
    assert.equal(wrong.status, 401)
    assert.equal(calls.length, 0)
})

test('webhook sem token configurado no servidor responde 503', async () => {
    state.webhookToken = ''
    const response = await request('/webhooks/asaas', { method: 'POST', body: EVENT, headers: { 'asaas-access-token': WEBHOOK_TOKEN } })
    assert.equal(response.status, 503)
})

test('webhook válido é processado com o evento normalizado', async () => {
    const response = await request('/webhooks/asaas', { method: 'POST', body: EVENT, headers: { 'asaas-access-token': WEBHOOK_TOKEN } })
    assert.equal(response.status, 200)
    assert.deepEqual(calls[0], ['handleWebhookEvent', {
        id: 'evt_1', event: 'PAYMENT_CONFIRMED', paymentId: 'pay_1', subscriptionId: 'sub_1', dueDate: '2026-11-29', billingType: 'PIX', value: null
    }])
})

test('falha ao processar o webhook responde 500 para o Asaas tentar de novo', async () => {
    state.errors.handleWebhookEvent = new Error('BILLING_WRITE_FAILED')
    const originalError = console.error
    console.error = () => {}
    try {
        const response = await request('/webhooks/asaas', { method: 'POST', body: EVENT, headers: { 'asaas-access-token': WEBHOOK_TOKEN } })
        assert.equal(response.status, 500)
    } finally {
        console.error = originalError
    }
})

test('admin com a própria barbearia bloqueada ainda abre o painel admin (sem 402)', async () => {
    state.access = { status: 'pending', hasAccess: false }
    const response = await request('/admin/barbershops', { headers: { Authorization: 'Bearer admin-token' } })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { barbershops: [] })
})

test('reembolso: consulta o prazo e devolve o novo status ao desistir', async () => {
    state.results.getRefundEligibility = { eligible: true, until: '2026-12-10', value: '35.00' }
    state.results.refundFirstPayment = { refundStatus: 'done', billing: { status: 'canceled', hasAccess: false } }

    const eligibility = await request('/billing/refund', { headers: AUTH })
    assert.equal(eligibility.status, 200)
    assert.deepEqual((await eligibility.json()).refund, { eligible: true, until: '2026-12-10', value: '35.00' })

    const refunded = await request('/billing/refund', { method: 'POST', headers: AUTH })
    assert.equal(refunded.status, 200)
    assert.deepEqual(await refunded.json(), { billing: { status: 'canceled', hasAccess: false }, refundStatus: 'done' })
    assert.equal((await request('/billing/refund', { method: 'POST' })).status, 401)
})

test('reembolso em análise no Asaas responde 200 com refundStatus pending e avisa o suporte no log', async () => {
    state.results.refundFirstPayment = { refundStatus: 'pending', billing: { status: 'canceled', hasAccess: true } }
    const warnings = []
    const originalWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    try {
        const response = await request('/billing/refund', { method: 'POST', headers: AUTH })
        assert.equal(response.status, 200)
        assert.equal((await response.json()).refundStatus, 'pending')
        assert.equal(warnings.length, 1)
        assert.match(warnings[0], /refund pending/)
    } finally {
        console.warn = originalWarn
    }
})

test('reembolso: fora do prazo responde 409 e falha do Asaas responde 502 com aviso de que o plano já foi cancelado', async () => {
    state.errors.refundFirstPayment = new Error('NOT_REFUNDABLE')
    const late = await request('/billing/refund', { method: 'POST', headers: AUTH })
    assert.equal(late.status, 409)
    assert.equal((await late.json()).code, 'NOT_REFUNDABLE')

    state.errors.refundFirstPayment = new Error('REFUND_FAILED', { cause: new Error('ASAAS_REQUEST_FAILED') })
    const originalError = console.error
    console.error = () => {}
    try {
        const failed = await request('/billing/refund', { method: 'POST', headers: AUTH })
        assert.equal(failed.status, 502)
        const body = await failed.json()
        assert.equal(body.code, 'REFUND_FAILED')
        assert.match(body.error, /plano foi cancelado/)
    } finally {
        console.error = originalError
        delete state.errors.refundFirstPayment
    }
})

test('troca de plano valida o plano e devolve o novo status', async () => {
    let response = await request('/billing/plan', { method: 'POST', headers: AUTH, body: { plan: 'weekly' } })
    assert.equal(response.status, 400)
    assert.equal(calls.length, 0)

    response = await request('/billing/plan', { method: 'POST', headers: AUTH, body: { plan: 'yearly' } })
    assert.equal(response.status, 200)
    assert.equal(calls[0][0], 'changePlan')
    assert.equal(calls[0].at(-1), 'yearly')
})

test('troca de plano traduz os erros do serviço', async () => {
    for (const [code, status] of [['PLAN_CHANGE_NOT_ALLOWED', 409], ['SAME_PLAN', 409], ['PLAN_CHANGE_FAILED', 502]]) {
        state.errors.changePlan = new Error(code)
        const response = await request('/billing/plan', { method: 'POST', headers: AUTH, body: { plan: 'yearly' } })
        assert.equal(response.status, status)
        assert.equal((await response.json()).code, code)
    }
})
