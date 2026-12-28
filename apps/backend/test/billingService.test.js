import { after, before, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const SHOP = 'aaaaaaaa-0000-4000-8000-000000000001'
const calls = []
let state

function ownerRow(overrides = {}) {
    return {
        barbershop_id: SHOP, status: 'pending', has_access: false, billing_type: null,
        current_period_end: null, grace_ends_on: null, canceled_at: null, has_asaas_subscription: false,
        ...overrides
    }
}

const userClient = {
    async rpc(name) {
        assert.equal(name, 'billing_owner_status')
        // rowQueue: rows returned by the next reads (the row changed meanwhile).
        const row = state.rowQueue?.length ? state.rowQueue.shift() : state.row
        return { data: row ? [row] : [], error: null }
    },
    from(table) {
        return {
            select() { return this },
            eq() { return this },
            async maybeSingle() {
                if (table === 'barbershops') return { data: state.shop, error: null }
                return { data: state.ids, error: null }
            }
        }
    }
}

mock.module('../src/config/supabase.js', {
    namedExports: { createUserClient: () => userClient, createPublicClient: () => userClient, supabase: userClient }
})

mock.module('../src/config/billing.js', {
    namedExports: {
        getAsaasConfig: () => ({ apiKey: 'key', baseUrl: 'https://asaas.test/v3', webhookToken: 'token' }),
        isBillingConfigured: () => state.configured,
        getCheckoutReturnUrl: () => state.returnUrl
    }
})

function asaasCall(name, result) {
    return async (arg) => {
        calls.push([`asaas.${name}`, arg])
        if (state.asaasErrors[name]) throw state.asaasErrors[name]
        return typeof result === 'function' ? result(arg) : result
    }
}

const DEFAULT_SUBSCRIPTION_PAYMENTS = {
    data: [
        { id: 'pay_old', status: 'RECEIVED', invoiceUrl: 'https://asaas.test/i/old' },
        { id: 'pay_1', status: 'PENDING', invoiceUrl: 'https://asaas.test/i/pay_1' }
    ]
}

mock.module('../src/services/asaasClient.js', {
    namedExports: {
        createAsaasClient: () => ({
            createCustomer: asaasCall('createCustomer', { id: 'cus_new' }),
            updateCustomer: async (id, customer) => {
                calls.push(['asaas.updateCustomer', id, customer])
                if (state.asaasErrors.updateCustomer) throw state.asaasErrors.updateCustomer
                return { id }
            },
            createSubscription: async (body) => {
                calls.push(['asaas.createSubscription', body])
                if (state.failFirstSubscription) {
                    const error = state.failFirstSubscription
                    state.failFirstSubscription = null
                    throw error
                }
                if (state.asaasErrors.createSubscription) throw state.asaasErrors.createSubscription
                return { id: 'sub_new' }
            },
            deleteSubscription: asaasCall('deleteSubscription', { deleted: true }),
            createCheckout: asaasCall('createCheckout', { id: 'chk_new', link: 'https://asaas.test/checkout/chk_new' }),
            cancelCheckout: asaasCall('cancelCheckout', { status: 'CANCELED' }),
            getSubscription: asaasCall('getSubscription', () => state.remoteSubscription),
            listSubscriptions: asaasCall('listSubscriptions', () => ({ data: state.barbershopSubscriptions ?? [] })),
            listCustomerPayments: asaasCall('listCustomerPayments', () => ({ data: state.customerPayments ?? [] })),
            refundPayment: asaasCall('refundPayment', () => state.refundResponse ?? { id: 'pay_1', status: 'REFUNDED', refunds: [{ status: 'DONE' }] }),
            listRefunds: asaasCall('listRefunds', () => ({ data: state.refunds ?? [] })),
            updateSubscription: async (id, body) => {
                calls.push(['asaas.updateSubscription', id, body])
                if (state.failNextUpdate) {
                    const failure = state.failNextUpdate
                    state.failNextUpdate = null
                    throw failure
                }
                if (state.asaasErrors.updateSubscription) throw state.asaasErrors.updateSubscription
                return { id }
            },
            deletePayment: async (id) => {
                calls.push(['asaas.deletePayment', id])
                if (state.asaasErrors.deletePayment && id === state.failDeleteId) throw state.asaasErrors.deletePayment
                return { deleted: true }
            },
            listPayments: async (filters) => {
                calls.push(['asaas.listPayments', filters])
                if (state.asaasErrors.listPayments) throw state.asaasErrors.listPayments
                const all = state.subscriptionPayments ?? (state.payments ?? DEFAULT_SUBSCRIPTION_PAYMENTS).data
                return { data: filters.status ? all.filter((payment) => payment.status === filters.status) : all }
            },
            updatePayment: async (id, body) => {
                calls.push(['asaas.updatePayment', id, body])
                const failure = state.asaasErrors.updatePayment
                if (failure && (!state.failPaymentOnly || state.failPaymentOnly === `${id}:${body.dueDate}`)) throw failure
                return { id }
            }
        })
    }
})

mock.module('../src/services/billingStore.js', {
    namedExports: {
        findSubscriptionByAsaasId: async (id) => { calls.push(['store.find', id]); return state.storedRow },
        findSubscriptionByCheckoutId: async (id) => { calls.push(['store.findByCheckout', id]); return state.checkoutRow },
        replaceCheckoutIfUnchanged: async (id, expected, patch) => {
            calls.push(['store.replaceCheckout', id, expected, patch])
            if (state.storeError) throw state.storeError
            return !state.lostCheckoutRace
        },
        replaceSubscriptionIfUnchanged: async (id, expected, patch) => {
            calls.push(['store.replace', id, expected, patch])
            if (state.storeError) throw state.storeError
            return !state.lostRace
        },
        updateSubscription: async (id, patch) => {
            calls.push(['store.update', id, patch])
            if (state.storeError) throw state.storeError
            if (state.applyUpdates) state.row = { ...state.row, ...patch, has_access: patch.status === 'active' }
        },
        // Same record as updateSubscription; statusRace = another request won.
        updateSubscriptionIfStatus: async (id, expectedStatus, patch) => {
            if (state.alwaysLoseStatusRace) return false
            if (state.statusRace) {
                calls.push(['store.updateIfStatus.lost', id, expectedStatus])
                state.storedRow = state.statusRace
                state.statusRace = null
                return false
            }
            calls.push(['store.update', id, patch])
            if (state.storeError) throw state.storeError
            if (state.applyUpdates) state.row = { ...state.row, ...patch, has_access: patch.status === 'active' }
            return true
        },
        hasProcessedEvent: async (id) => { calls.push(['store.hasEvent', id]); return state.processed instanceof Set ? state.processed.has(id) : state.processed },
        recordEvent: async (event) => { calls.push(['store.record', event.id]) },
        recordReferralPayment: async (...args) => {
            calls.push(['store.referralPayment', ...args])
            if (state.referralError) throw state.referralError
        },
        reverseReferralPayment: async (id) => { calls.push(['store.referralReversal', id]) }
    }
})

mock.module('../src/services/contractEmail.js', {
    namedExports: {
        sendContractConfirmation: async (args) => { calls.push(['email.contract', args]); return true }
    }
})

let service
before(async () => {
    service = await import('../src/services/billingService.js')
})
after(() => mock.restoreAll())

beforeEach(() => {
    calls.length = 0
    state = { shop: { name: 'Barbearia do Zé', barber_name: 'José da Silva' }, row: ownerRow(), ids: {}, configured: true, asaasErrors: {}, storedRow: null, processed: false, storeError: null, payments: null, applyUpdates: false,
        lostRace: false, returnUrl: 'https://api.naval.test/billing/return', remoteSubscription: { id: 'sub_x', checkoutSession: null }, checkoutRow: null }
})

function called(name) {
    return calls.filter(([callName]) => callName === name)
}

// Patches written to the row, plain or compare-and-set, in order.
function writtenPatches() {
    return calls.filter(([name]) => name === 'store.update' || name === 'store.replaceCheckout').map((call) => call.at(-1))
}

test('checkout novo cria cliente e assinatura de R$ 35 vencendo hoje e devolve o link da fatura', async () => {
    const result = await service.startCheckout('token', { id: 'user-1', email: 'dono@example.com' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.deepEqual(result, { checkoutUrl: 'https://asaas.test/i/pay_1' })
    assert.deepEqual(called('asaas.createCustomer')[0][1], {
        name: 'José da Silva', cpfCnpj: '52998224725', email: 'dono@example.com', externalReference: SHOP
    })
    const subscription = called('asaas.createSubscription')[0][1]
    assert.equal(subscription.value, 35)
    assert.equal(subscription.cycle, 'MONTHLY')
    assert.equal(subscription.billingType, 'PIX')
    assert.equal(subscription.nextDueDate, service.fortalezaToday())
    // NAVAL charges Pix one invoice at a time; the Pix Automático offer stays off.
    assert.equal(subscription.pixAutomaticAuthorizationMode, 'DISABLED')
    assert.deepEqual(called('store.replace')[0], ['store.replace', SHOP, null, {
        status: 'pending', asaas_customer_id: 'cus_new', asaas_subscription_id: 'sub_new', billing_type: 'PIX', plan: 'monthly', canceled_at: null
    }])
    assert.equal(called('asaas.deleteSubscription').length, 0)
})

test('assinatura nova volta para o painel automaticamente depois do pagamento', async () => {
    await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.deepEqual(called('asaas.createSubscription')[0][1].callback, {
        successUrl: 'https://api.naval.test/billing/return/paid',
        autoRedirect: true
    })
})

test('se o Asaas recusar o endereço de retorno, cria a assinatura sem redirecionamento', async () => {
    let attempts = 0
    state.asaasErrors.createSubscription = null
    state.failFirstSubscription = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 400, message: 'domínio não cadastrado' } })
    const originalError = console.error
    console.error = () => { attempts += 1 }
    try {
        await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })
    } finally {
        console.error = originalError
    }

    const created = called('asaas.createSubscription').map(([, body]) => body)
    assert.equal(created.length, 2)
    assert.ok(created[0].callback)
    assert.equal(created[1].callback, undefined)
    assert.equal(called('store.replace')[0][3].asaas_subscription_id, 'sub_new')
    assert.equal(attempts, 1)
})

test('sem URL pública de retorno, a assinatura é criada sem redirecionamento', async () => {
    state.returnUrl = null

    await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.equal(called('asaas.createSubscription')[0][1].callback, undefined)
})

test('sem nome do barbeiro, o cliente do Asaas usa o nome da barbearia', async () => {
    state.shop = { name: 'Barbearia do Zé', barber_name: '   ' }

    await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.equal(called('asaas.createCustomer')[0][1].name, 'Barbearia do Zé')
})

test('se o banco não salvar o checkout, apaga a assinatura recém-criada no Asaas e repassa o erro', async () => {
    state.storeError = new Error('BILLING_WRITE_FAILED')

    await assert.rejects(
        service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' }),
        { message: 'BILLING_WRITE_FAILED' }
    )
    assert.deepEqual(called('asaas.deleteSubscription').map(([, id]) => id), ['sub_new'])
})

test('falha ao desfazer no Asaas não esconde o erro original do banco', async () => {
    state.storeError = new Error('BILLING_WRITE_FAILED')
    state.asaasErrors.deleteSubscription = new Error('ASAAS_UNAVAILABLE')

    await assert.rejects(
        service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' }),
        { message: 'BILLING_WRITE_FAILED' }
    )
})

test('refazer checkout pendente apaga a assinatura antiga e reaproveita o cliente', async () => {
    state.ids = { asaas_customer_id: 'cus_old', asaas_subscription_id: 'sub_old' }
    await service.startCheckout('token', { id: 'user-1', email: 'dono@example.com' }, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD' })

    assert.deepEqual(called('asaas.deleteSubscription')[0][1], 'sub_old')
    assert.equal(called('asaas.createCustomer').length, 0)
    assert.equal(called('asaas.createSubscription')[0][1].customer, 'cus_old')
    // Card subscriptions never get the Pix Automático offer: the field is not sent.
    assert.equal('pixAutomaticAuthorizationMode' in called('asaas.createSubscription')[0][1], false)
    // A customer created before (e.g. with the barbershop name) gets the barber's name.
    // ...and the e-mail, without which Asaas cannot send the Pix charges.
    assert.deepEqual(called('asaas.updateCustomer')[0].slice(1), ['cus_old', { name: 'José da Silva', cpfCnpj: '52998224725', email: 'dono@example.com' }])
})

test('falha ao atualizar o nome do cliente no Asaas não impede a assinatura', async () => {
    state.ids = { asaas_customer_id: 'cus_old' }
    state.asaasErrors.updateCustomer = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 400 } })
    const originalError = console.error
    console.error = () => {}
    try {
        await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })
    } finally {
        console.error = originalError
    }

    assert.equal(called('asaas.createSubscription')[0][1].customer, 'cus_old')
})

test('reassinar com período ainda pago só cobra no fim do período e libera na hora', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_customer_id: 'cus_old', asaas_subscription_id: 'sub_old' }

    const result = await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.deepEqual(result, { checkoutUrl: null })
    assert.equal(called('asaas.createSubscription')[0][1].nextDueDate, '2099-01-10')
    assert.equal(called('store.replace')[0][3].status, 'active')
})

test('inadimplente bloqueado que gera nova cobrança apaga a assinatura antiga para não cobrar em dobro', async () => {
    state.row = ownerRow({ status: 'past_due', has_access: false, current_period_end: '2026-10-01', has_asaas_subscription: true })
    state.ids = { asaas_customer_id: 'cus_old', asaas_subscription_id: 'sub_old' }

    await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.deepEqual(called('asaas.deleteSubscription').map(([, id]) => id), ['sub_old'])
    assert.equal(called('asaas.createSubscription').length, 1)
    assert.deepEqual(called('store.replace')[0].slice(2, 3), ['sub_old'])
    assert.equal(called('store.replace')[0][3].asaas_subscription_id, 'sub_new')
})

test('checkout simultâneo: quem perde a corrida apaga a própria assinatura e não sobrescreve a outra', async () => {
    state.ids = { asaas_customer_id: 'cus_old' }
    state.lostRace = true

    await assert.rejects(
        service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' }),
        { message: 'CHECKOUT_IN_PROGRESS' }
    )
    assert.deepEqual(called('store.replace')[0].slice(1, 3), [SHOP, null])
    assert.deepEqual(called('asaas.deleteSubscription').map(([, id]) => id), ['sub_new'])
})

test('reativar com cartão no período pago abre o Checkout do Asaas cobrando só no fim do período', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_customer_id: 'cus_old', asaas_subscription_id: 'sub_old' }

    const result = await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD' })

    assert.deepEqual(result, { checkoutUrl: 'https://asaas.test/checkout/chk_new', firstChargeOn: '2099-01-10' })
    const checkout = called('asaas.createCheckout')[0][1]
    assert.deepEqual(checkout.billingTypes, ['CREDIT_CARD'])
    assert.deepEqual(checkout.chargeTypes, ['RECURRENT'])
    assert.deepEqual(checkout.subscription, { cycle: 'MONTHLY', nextDueDate: '2099-01-10' })
    assert.equal(checkout.items[0].value, 35)
    assert.equal(checkout.externalReference, SHOP)
    assert.deepEqual(checkout.callback, {
        successUrl: 'https://api.naval.test/billing/return/paid',
        cancelUrl: 'https://api.naval.test/billing/return'
    })
    // Nothing is charged or reactivated until Asaas confirms the card.
    assert.equal(called('asaas.createSubscription').length, 0)
    assert.equal(called('asaas.createCustomer').length, 0)
    // Saved only if no other checkout was saved meanwhile, with its creation time.
    const [, shop, expected, patch] = called('store.replaceCheckout')[0]
    assert.deepEqual([shop, expected, patch.asaas_checkout_id], [SHOP, null, 'chk_new'])
    assert.ok(Date.parse(patch.asaas_checkout_created_at) <= Date.now())
    assert.equal(called('store.update').length, 0)
})

test('reativar de novo cancela o checkout anterior para nunca haver duas assinaturas', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_checkout_id: 'chk_old' }
    state.asaasErrors.cancelCheckout = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 404 } })

    await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD' })

    assert.deepEqual(called('asaas.cancelCheckout').map(([, id]) => id), ['chk_old'])
    assert.equal(called('asaas.createCheckout').length, 1)
})

test('reativar com cartão sem URL pública de retorno não chama o Asaas', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10' })
    state.returnUrl = null

    await assert.rejects(
        service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD' }),
        { message: 'CARD_CHECKOUT_NOT_CONFIGURED' }
    )
    assert.equal(calls.filter(([name]) => name.startsWith('asaas.')).length, 0)
})

test('assinar com Pix descarta o checkout de cartão pendente', async () => {
    state.ids = { asaas_checkout_id: 'chk_old' }

    await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.deepEqual(called('asaas.cancelCheckout').map(([, id]) => id), ['chk_old'])
    assert.equal(called('store.replace')[0][3].asaas_checkout_id, null)
})

test('assinar com Pix durante o teste grátis só cobra no fim do teste', async () => {
    state.row = ownerRow({ status: 'trial', has_access: true, current_period_end: '2099-01-10' })

    const result = await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.deepEqual(result, { checkoutUrl: null })
    assert.equal(called('asaas.createSubscription')[0][1].nextDueDate, '2099-01-10')
    assert.equal(called('store.replace')[0][3].status, 'active')
})

test('assinar com cartão durante o teste grátis abre o Checkout cobrando só no fim do teste', async () => {
    state.row = ownerRow({ status: 'trial', has_access: true, current_period_end: '2099-01-10' })

    const result = await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD' })

    assert.deepEqual(result, { checkoutUrl: 'https://asaas.test/checkout/chk_new', firstChargeOn: '2099-01-10' })
    assert.deepEqual(called('asaas.createCheckout')[0][1].subscription, { cycle: 'MONTHLY', nextDueDate: '2099-01-10' })
    assert.equal(called('asaas.createSubscription').length, 0)
})

test('assinar no último dia do teste grátis mantém o acesso e cobra nesse dia', async () => {
    const today = service.fortalezaToday()
    state.row = ownerRow({ status: 'trial', has_access: true, current_period_end: today })

    const result = await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.deepEqual(result, { checkoutUrl: null })
    assert.equal(called('asaas.createSubscription')[0][1].nextDueDate, today)
    assert.equal(called('store.replace')[0][3].status, 'active')
})

test('cartão no último dia do teste grátis vai para o Checkout sem cobrar antes', async () => {
    const today = service.fortalezaToday()
    state.row = ownerRow({ status: 'trial', has_access: true, current_period_end: today })

    const result = await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD' })

    assert.equal(result.firstChargeOn, today)
    assert.equal(called('asaas.createSubscription').length, 0)
})

test('cancelada no último dia pago assina como nova, cobrando hoje', async () => {
    const today = service.fortalezaToday()
    state.row = ownerRow({ status: 'canceled', has_access: false, current_period_end: today })

    await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.equal(called('store.replace')[0][3].status, 'pending')
})

test('teste grátis vencido assina normalmente, cobrando hoje', async () => {
    state.row = ownerRow({ status: 'trial', has_access: false, current_period_end: '2020-01-10' })

    await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.notEqual(called('asaas.createSubscription')[0][1].nextDueDate, '2020-01-10')
    assert.equal(called('store.replace')[0][3].status, 'pending')
})

test('não cria checkout para assinatura ativa ou conta isenta', async () => {
    state.row = ownerRow({ status: 'active', has_access: true })
    await assert.rejects(service.startCheckout('token', { id: 'u' }, { cpfCnpj: '52998224725', billingType: 'PIX' }), { message: 'ALREADY_SUBSCRIBED' })
    state.row = ownerRow({ status: 'exempt', has_access: true })
    await assert.rejects(service.startCheckout('token', { id: 'u' }, { cpfCnpj: '52998224725', billingType: 'PIX' }), { message: 'ALREADY_SUBSCRIBED' })
    assert.equal(calls.filter(([name]) => name.startsWith('asaas.')).length, 0)
})

test('sem configuração do Asaas não chama nada externo', async () => {
    state.configured = false
    await assert.rejects(service.startCheckout('token', { id: 'u' }, { cpfCnpj: '52998224725', billingType: 'PIX' }), { message: 'BILLING_NOT_CONFIGURED' })
    await assert.rejects(service.cancelSubscription('token', 'u'), { message: 'BILLING_NOT_CONFIGURED' })
    assert.equal(calls.length, 0)
})

test('cancelar assinatura ativa apaga no Asaas e marca cancelada', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_1' }

    await service.cancelSubscription('token', 'user-1')

    assert.deepEqual(called('asaas.deleteSubscription')[0][1], 'sub_1')
    const [, id, patch] = called('store.update')[0]
    assert.equal(id, SHOP)
    assert.equal(patch.status, 'canceled')
    assert.ok(patch.canceled_at)
})

test('cancelar tolera assinatura já apagada no Asaas e recusa quando não há o que cancelar', async () => {
    state.row = ownerRow({ status: 'past_due', has_access: true })
    state.ids = { asaas_subscription_id: 'sub_gone' }
    state.asaasErrors.deleteSubscription = new Error('ASAAS_REQUEST_FAILED', { cause: { status: 404 } })
    await service.cancelSubscription('token', 'user-1')
    assert.equal(called('store.update')[0][2].status, 'canceled')

    state.row = ownerRow({ status: 'pending' })
    await assert.rejects(service.cancelSubscription('token', 'user-1'), { message: 'NOTHING_TO_CANCEL' })
})

test('se o Asaas falhar ao apagar a assinatura, não marca como cancelada (a cobrança seguiria)', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.asaasErrors.deleteSubscription = new Error('ASAAS_REQUEST_FAILED', { cause: { status: 500 } })

    await assert.rejects(service.cancelSubscription('token', 'user-1'), { message: 'ASAAS_REQUEST_FAILED' })

    assert.equal(called('store.update').length, 0)
})

test('status mostra o link da fatura em aberto quando está pendente', async () => {
    state.row = ownerRow({ status: 'pending', has_asaas_subscription: true })
    state.ids = { asaas_subscription_id: 'sub_1' }

    const billing = await service.getBilling('token')

    assert.equal(billing.invoiceUrl, 'https://asaas.test/i/pay_1')
    assert.equal(billing.price, '35.00')
    assert.equal(billing.hasAccess, false)
})

test('status concilia pagamento cujo webhook se perdeu e já devolve o acesso liberado', async () => {
    state.row = ownerRow({ status: 'pending', has_asaas_subscription: true })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.storedRow = { barbershop_id: SHOP, status: 'pending', current_period_end: null, billing_type: 'CREDIT_CARD' }
    state.applyUpdates = true
    state.payments = { data: [{ id: 'pay_1', status: 'CONFIRMED', dueDate: '2026-11-29', billingType: 'CREDIT_CARD', invoiceUrl: 'https://asaas.test/i/pay_1' }] }

    const billing = await service.getBilling('token')

    assert.equal(billing.status, 'active')
    assert.equal(billing.hasAccess, true)
    assert.equal(billing.currentPeriodEnd, '2026-12-29')
    assert.equal(billing.invoiceUrl, null)
    assert.deepEqual(called('store.find').map(([, id]) => id), ['sub_1'])
    assert.deepEqual(called('store.record').map(([, id]) => id), ['reconcile:pay_1:PAYMENT_CONFIRMED'])
})

test('status não regrava quando a conciliação já foi aplicada', async () => {
    state.row = ownerRow({ status: 'pending', has_asaas_subscription: true })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.processed = true
    state.payments = { data: [{ id: 'pay_1', status: 'CONFIRMED', dueDate: '2026-11-29' }] }

    await service.getBilling('token')

    assert.equal(called('store.update').length, 0)
    assert.equal(called('store.record').length, 0)
})

test('status avisa que o cartão da reativação ainda não foi confirmado', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: true })
    state.ids = { asaas_checkout_id: 'chk_1', asaas_checkout_created_at: new Date().toISOString() }

    const billing = await service.getBilling('token')

    assert.equal(billing.cardPending, true)
    assert.equal(calls.filter(([name]) => name.startsWith('asaas.')).length, 0)
})

test('status avisa o cartão em confirmação também durante o teste grátis', async () => {
    state.row = ownerRow({ status: 'trial', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_checkout_id: 'chk_1', asaas_checkout_created_at: new Date().toISOString() }

    const billing = await service.getBilling('token')

    assert.equal(billing.cardPending, true)
    assert.equal(calls.filter(([name]) => name.startsWith('asaas.')).length, 0)
})

test('status continua funcionando se o Asaas falhar', async () => {
    state.row = ownerRow({ status: 'past_due', has_access: true, has_asaas_subscription: true })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.asaasErrors.listPayments = new Error('ASAAS_UNAVAILABLE')
    const originalError = console.error
    console.error = () => {}
    try {
        const billing = await service.getBilling('token')
        assert.equal(billing.status, 'past_due')
        assert.equal(billing.invoiceUrl, null)
    } finally {
        console.error = originalError
    }
})

const PAID = { id: 'evt_1', event: 'PAYMENT_CONFIRMED', paymentId: 'pay_1', subscriptionId: 'sub_1', dueDate: '2026-11-29', billingType: 'PIX' }

test('webhook de pagamento ativa a assinatura e registra o evento', async () => {
    state.storedRow = { barbershop_id: SHOP, status: 'pending', current_period_end: null, billing_type: 'PIX' }

    assert.deepEqual(await service.handleWebhookEvent(PAID), { duplicate: false, applied: true })
    assert.deepEqual(called('store.update')[0], ['store.update', SHOP, {
        status: 'active', current_period_end: '2026-12-29', billing_type: 'PIX'
    }])
    assert.deepEqual(called('store.record')[0], ['store.record', 'evt_1'])
})

test('webhook repetido não é processado de novo', async () => {
    state.processed = true
    assert.deepEqual(await service.handleWebhookEvent(PAID), { duplicate: true, applied: false })
    assert.equal(called('store.update').length, 0)
    assert.equal(called('store.record').length, 0)
})

test('webhook de assinatura desconhecida é registrado e ignorado', async () => {
    state.storedRow = null
    assert.deepEqual(await service.handleWebhookEvent(PAID), { duplicate: false, applied: false })
    assert.equal(called('asaas.getSubscription').length, 1)
    assert.equal(called('store.update').length, 0)
    assert.equal(called('store.record').length, 1)
})

test('assinatura criada pelo checkout de reativação é ligada à barbearia no primeiro aviso', async () => {
    state.storedRow = null
    state.remoteSubscription = { id: 'sub_chk', customer: 'cus_chk', billingType: 'CREDIT_CARD', checkoutSession: 'chk_1' }
    state.checkoutRow = { barbershop_id: SHOP, status: 'canceled', current_period_end: '2026-12-29', billing_type: 'CREDIT_CARD', asaas_checkout_id: 'chk_1' }
    const created = { id: 'evt_c', event: 'PAYMENT_CREATED', paymentId: 'pay_c', subscriptionId: 'sub_chk', dueDate: '2026-12-29', billingType: 'CREDIT_CARD' }

    assert.deepEqual(await service.handleWebhookEvent(created), { duplicate: false, applied: true })
    assert.deepEqual(called('store.findByCheckout').map(([, id]) => id), ['chk_1'])
    // Linked only if the row still points at that checkout.
    assert.deepEqual(called('store.replaceCheckout'), [['store.replaceCheckout', SHOP, 'chk_1', {
        status: 'active', asaas_subscription_id: 'sub_chk', asaas_customer_id: 'cus_chk',
        billing_type: 'CREDIT_CARD', canceled_at: null, asaas_checkout_id: null, asaas_checkout_created_at: null
    }]])
})

test('cobrança paga de assinatura do checkout ainda não ligada liga e estende o período', async () => {
    state.storedRow = null
    state.remoteSubscription = { id: 'sub_chk', customer: 'cus_chk', billingType: 'CREDIT_CARD', checkoutSession: 'chk_1' }
    state.checkoutRow = { barbershop_id: SHOP, status: 'canceled', current_period_end: '2026-12-29', billing_type: 'CREDIT_CARD', asaas_checkout_id: 'chk_1' }
    const paid = { id: 'evt_p', event: 'PAYMENT_CONFIRMED', paymentId: 'pay_c', subscriptionId: 'sub_chk', dueDate: '2026-12-29', billingType: 'CREDIT_CARD' }

    await service.handleWebhookEvent(paid)

    const patches = writtenPatches()
    assert.equal(patches[0].asaas_subscription_id, 'sub_chk')
    assert.deepEqual(patches[1], { status: 'active', current_period_end: '2027-01-29', billing_type: 'CREDIT_CARD' })
})

test('assinatura do checkout feito durante o teste grátis é ligada à barbearia', async () => {
    state.storedRow = null
    state.remoteSubscription = { id: 'sub_chk', customer: 'cus_chk', billingType: 'CREDIT_CARD', checkoutSession: 'chk_1' }
    state.checkoutRow = { barbershop_id: SHOP, status: 'trial', current_period_end: '2026-12-29', billing_type: null, asaas_checkout_id: 'chk_1' }
    const created = { id: 'evt_t', event: 'PAYMENT_CREATED', paymentId: 'pay_t', subscriptionId: 'sub_chk', dueDate: '2026-12-29', billingType: 'CREDIT_CARD' }

    assert.deepEqual(await service.handleWebhookEvent(created), { duplicate: false, applied: true })
    assert.equal(writtenPatches()[0].status, 'active')
})

test('assinatura de checkout que não é o pendente da barbearia não é ligada', async () => {
    state.storedRow = null
    state.remoteSubscription = { id: 'sub_chk', customer: 'cus_chk', billingType: 'CREDIT_CARD', checkoutSession: 'chk_1' }
    // Already paying through another subscription: never link a second one.
    state.checkoutRow = { barbershop_id: SHOP, status: 'active', current_period_end: '2026-12-29', asaas_checkout_id: 'chk_1', asaas_subscription_id: 'sub_other' }
    const originalError = console.error
    console.error = () => {}
    try {
        assert.deepEqual(await service.handleWebhookEvent(PAID), { duplicate: false, applied: false })
    } finally {
        console.error = originalError
    }
    assert.equal(called('store.update').length, 0)
})

test('exclusão de conta para a assinatura e o checkout pendente no Asaas', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true })
    state.ids = { asaas_subscription_id: 'sub_1', asaas_checkout_id: 'chk_1' }

    await service.stopBillingForAccountDeletion('token')

    assert.equal(called('asaas.cancelCheckout')[0][1], 'chk_1')
    assert.equal(called('asaas.deleteSubscription')[0][1], 'sub_1')
})

test('exclusão de conta sem nada no Asaas não chama o Asaas, nem exige a configuração', async () => {
    state.configured = false
    state.row = ownerRow({ status: 'pending' })
    state.ids = {}

    await service.stopBillingForAccountDeletion('token')

    assert.equal(calls.length, 0)
})

test('exclusão de conta com assinatura no Asaas e sem configuração é recusada', async () => {
    state.configured = false
    state.row = ownerRow({ status: 'active', has_access: true })
    state.ids = { asaas_subscription_id: 'sub_1' }

    await assert.rejects(service.stopBillingForAccountDeletion('token'), { message: 'BILLING_NOT_CONFIGURED' })
})

test('falha do Asaas ao apagar a assinatura interrompe a exclusão da conta', async () => {
    state.row = ownerRow({ status: 'active', has_access: true })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.asaasErrors.deleteSubscription = new Error('ASAAS_REQUEST_FAILED', { cause: { status: 500 } })

    await assert.rejects(service.stopBillingForAccountDeletion('token'), { message: 'ASAAS_REQUEST_FAILED' })
})

function paidToday(overrides = {}) {
    const today = service.fortalezaToday()
    return { id: 'pay_1', status: 'RECEIVED', value: 35, dateCreated: today, paymentDate: today, ...overrides }
}

test('reembolso: mostra o prazo enquanto o primeiro pagamento tem até 7 dias', async () => {
    state.row = ownerRow({ status: 'active', has_access: true })
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_1' }
    state.customerPayments = [paidToday()]

    const refund = await service.getRefundEligibility('token')

    assert.equal(refund.eligible, true)
    assert.equal(refund.value, '35.00')
    assert.equal(refund.until > service.fortalezaToday(), true)
    assert.equal(called('asaas.listCustomerPayments')[0][1], 'cus_1')
})

test('reembolso: sem cliente no Asaas, conta isenta ou cobrança desligada não há o que devolver', async () => {
    state.row = ownerRow({ status: 'active', has_access: true })
    state.ids = {}
    assert.deepEqual(await service.getRefundEligibility('token'), { eligible: false })

    state.row = ownerRow({ status: 'exempt', has_access: true })
    state.ids = { asaas_customer_id: 'cus_1' }
    assert.deepEqual(await service.getRefundEligibility('token'), { eligible: false })

    state.configured = false
    state.row = ownerRow({ status: 'active', has_access: true })
    assert.deepEqual(await service.getRefundEligibility('token'), { eligible: false })
    assert.equal(called('asaas.listCustomerPayments').length, 0)
})

test('reembolso: para a cobrança, cancela, devolve o pagamento e encerra o acesso hoje', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-01' })
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_1', asaas_checkout_id: 'chk_1' }
    state.customerPayments = [paidToday()]

    const result = await service.refundFirstPayment('token', 'user-1')
    assert.deepEqual(called('store.referralReversal'), [['store.referralReversal', 'pay_1']])

    assert.equal(result.refundStatus, 'done')
    const order = calls.map(([name]) => name).filter((name) => /asaas\.(cancelCheckout|deleteSubscription|refundPayment)|store\.(update|record)/.test(name))
    // The request is recorded first, so a failed refund can be retried after the 7 days.
    assert.deepEqual(order, ['store.record', 'asaas.cancelCheckout', 'asaas.deleteSubscription', 'store.update', 'asaas.refundPayment', 'store.update', 'store.record'])
    const [firstUpdate, secondUpdate] = called('store.update')
    assert.equal(firstUpdate[2].status, 'canceled')
    assert.ok(firstUpdate[2].canceled_at)
    assert.deepEqual(secondUpdate[2], { current_period_end: service.fortalezaToday() })
    assert.equal(called('asaas.refundPayment')[0][1], 'pay_1')
    assert.deepEqual(called('store.record').map(([, id]) => id), ['naval-refund-request:pay_1', 'naval-refund:pay_1'])
})

test('estorno em análise no Asaas: plano cancelado, sem dizer que devolveu e sem cortar o acesso', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-01' })
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_1' }
    state.customerPayments = [paidToday()]
    // Real Asaas answer: the charge stays RECEIVED and the refund waits for approval.
    state.refundResponse = { id: 'pay_1', status: 'RECEIVED', refunds: [{ status: 'AWAITING_CRITICAL_ACTION_AUTHORIZATION', value: 35 }] }

    const result = await service.refundFirstPayment('token', 'user-1')

    assert.equal(result.refundStatus, 'pending')
    assert.deepEqual(called('store.update').map(([, , patch]) => Object.keys(patch).sort()), [['canceled_at', 'status']])
    assert.deepEqual(called('store.record').map(([, id]) => id), ['naval-refund-request:pay_1'])
})

test('estorno cancelado pelo Asaas é falha: o dono pode pedir de novo', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-01' })
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_1' }
    state.customerPayments = [paidToday()]
    state.refundResponse = { id: 'pay_1', status: 'RECEIVED', refunds: [{ status: 'CANCELLED' }] }

    await assert.rejects(service.refundFirstPayment('token', 'user-1'), { message: 'REFUND_FAILED' })
    assert.deepEqual(called('store.update').map(([, , patch]) => patch.status), ['canceled'])
    assert.deepEqual(called('store.record').map(([, id]) => id), ['naval-refund-request:pay_1'])
})

test('pedir de novo com estorno já em andamento responde em análise, não falha', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-01' })
    state.ids = { asaas_customer_id: 'cus_1' }
    state.customerPayments = [paidToday()]
    state.asaasErrors.refundPayment = new Error('ASAAS_REQUEST_FAILED', { cause: { status: 400, message: 'O estorno dessa cobrança já está em andamento.' } })
    state.refunds = [{ status: 'AWAITING_CRITICAL_ACTION_AUTHORIZATION' }]

    const result = await service.refundFirstPayment('token', 'user-1')

    assert.equal(result.refundStatus, 'pending')
    assert.equal(called('asaas.listRefunds')[0][1], 'pay_1')
    assert.deepEqual(called('store.record').map(([, id]) => id), ['naval-refund-request:pay_1'])
})

test('aba Assinatura: pedido feito e estorno em análise não mostra o botão de novo', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true })
    state.ids = { asaas_customer_id: 'cus_1' }
    state.customerPayments = [paidToday()]
    state.processed = new Set(['naval-refund-request:pay_1'])
    state.refunds = [{ status: 'PENDING' }]

    assert.deepEqual(await service.getRefundEligibility('token'), { eligible: false, pending: true, value: '35.00' })

    // Cancelled by Asaas: the owner can ask again.
    state.refunds = [{ status: 'CANCELLED' }]
    assert.equal((await service.getRefundEligibility('token')).eligible, true)

    // Never asked: no extra call to Asaas.
    calls.length = 0
    state.processed = new Set()
    assert.equal((await service.getRefundEligibility('token')).eligible, true)
    assert.equal(called('asaas.listRefunds').length, 0)
})

test('reembolso fora do prazo ou repetido é recusado sem mexer no Asaas', async () => {
    state.row = ownerRow({ status: 'active', has_access: true })
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_1' }
    state.customerPayments = [paidToday({ status: 'REFUNDED' })]

    await assert.rejects(service.refundFirstPayment('token', 'user-1'), { message: 'NOT_REFUNDABLE' })
    assert.equal(called('asaas.deleteSubscription').length + called('asaas.refundPayment').length + called('store.update').length, 0)
})

test('se o estorno falhar, o plano fica cancelado e o pedido pode ser repetido', async () => {
    state.row = ownerRow({ status: 'active', has_access: true })
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_1' }
    state.customerPayments = [paidToday()]
    state.asaasErrors.refundPayment = new Error('ASAAS_REQUEST_FAILED', { cause: { status: 400, message: 'saldo insuficiente' } })

    await assert.rejects(service.refundFirstPayment('token', 'user-1'), { message: 'REFUND_FAILED' })
    assert.deepEqual(called('store.update').map(([, , patch]) => patch.status), ['canceled'])
    assert.deepEqual(called('store.record').map(([, id]) => id), ['naval-refund-request:pay_1'])

    // Retry: the plan is canceled now, the payment is still refundable.
    state.row = ownerRow({ status: 'canceled', has_access: true })
    state.asaasErrors = { deleteSubscription: new Error('ASAAS_REQUEST_FAILED', { cause: { status: 404 } }) }
    await service.refundFirstPayment('token', 'user-1')
    assert.equal(called('asaas.refundPayment').length, 2)
})

test('pedido feito no prazo que falhou ainda pode ser repetido depois dos 7 dias', async () => {
    const paidLongAgo = paidToday({ dateCreated: '2026-11-01', paymentDate: '2026-11-01' })
    state.row = ownerRow({ status: 'canceled', has_access: true })
    state.ids = { asaas_customer_id: 'cus_1' }
    state.customerPayments = [paidLongAgo]

    // Out of the window and never requested: refused.
    state.processed = new Set()
    assert.deepEqual(await service.getRefundEligibility('token'), { eligible: false })
    await assert.rejects(service.refundFirstPayment('token', 'user-1'), { message: 'NOT_REFUNDABLE' })

    // Requested in time (the refund failed on Asaas): still refundable.
    state.processed = new Set(['naval-refund-request:pay_1'])
    assert.equal((await service.getRefundEligibility('token')).eligible, true)
    await service.refundFirstPayment('token', 'user-1')
    assert.equal(called('asaas.refundPayment').at(-1)[1], 'pay_1')
})

test('se o Asaas não parar a assinatura, não devolve nem cancela (evita cobrança depois do reembolso)', async () => {
    state.row = ownerRow({ status: 'active', has_access: true })
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_1' }
    state.customerPayments = [paidToday()]
    state.asaasErrors.deleteSubscription = new Error('ASAAS_REQUEST_FAILED', { cause: { status: 500 } })

    await assert.rejects(service.refundFirstPayment('token', 'user-1'), { message: 'ASAAS_REQUEST_FAILED' })
    assert.equal(called('asaas.refundPayment').length + called('store.update').length, 0)
})

test('e-mail de contratação: primeiro pagamento confirmado envia a confirmação', async () => {
    state.storedRow = { barbershop_id: SHOP, status: 'pending', current_period_end: null, billing_type: 'PIX', asaas_customer_id: 'cus_1' }

    await service.handleWebhookEvent(PAID)

    const [[, args]] = called('email.contract')
    assert.equal(args.customerId, 'cus_1')
    assert.equal(args.billingType, 'PIX')
    assert.equal(args.nextChargeOn, '2026-12-29')
})

test('e-mail de contratação: renovação e pagamento atrasado não reenviam', async () => {
    for (const status of ['active', 'past_due']) {
        calls.length = 0
        state.storedRow = { barbershop_id: SHOP, status, current_period_end: '2026-11-29', billing_type: 'PIX', asaas_customer_id: 'cus_1' }
        await service.handleWebhookEvent(PAID)
        assert.equal(called('email.contract').length, 0, status)
    }
})

test('e-mail de contratação: fim do teste grátis com pagamento confirma a contratação', async () => {
    state.storedRow = { barbershop_id: SHOP, status: 'trial', current_period_end: '2026-11-29', billing_type: 'PIX', asaas_customer_id: 'cus_1' }
    await service.handleWebhookEvent(PAID)
    assert.equal(called('email.contract').length, 1)
})

test('e-mail de contratação: reativação com cartão confirma ao ligar a assinatura do checkout', async () => {
    state.storedRow = null
    state.remoteSubscription = { id: 'sub_chk', customer: 'cus_chk', billingType: 'CREDIT_CARD', checkoutSession: 'chk_1', nextDueDate: '2026-12-29' }
    state.checkoutRow = { barbershop_id: SHOP, status: 'canceled', current_period_end: '2026-12-29', billing_type: 'CREDIT_CARD', asaas_checkout_id: 'chk_1' }

    await service.handleWebhookEvent({ id: 'evt_c', event: 'PAYMENT_CREATED', paymentId: 'pay_c', subscriptionId: 'sub_chk', dueDate: '2026-12-29' })

    const sent = called('email.contract')
    assert.equal(sent.length, 1)
    assert.deepEqual({ customerId: sent[0][1].customerId, nextChargeOn: sent[0][1].nextChargeOn }, { customerId: 'cus_chk', nextChargeOn: '2026-12-29' })
})

test('e-mail de contratação: reativação com Pix no período pago confirma na hora; assinatura nova pendente não', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_customer_id: 'cus_old', asaas_subscription_id: 'sub_old' }
    await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })
    assert.deepEqual(called('email.contract').map(([, args]) => [args.customerId, args.nextChargeOn]), [['cus_old', '2099-01-10']])

    calls.length = 0
    state.row = ownerRow({ status: 'pending' })
    state.ids = {}
    await service.startCheckout('token', { id: 'user-1', email: 'dono@example.com' }, { cpfCnpj: '52998224725', billingType: 'PIX' })
    assert.equal(called('email.contract').length, 0)
})

const PENDING_NEXT = { id: 'pay_next', status: 'PENDING', dueDate: '2099-01-10', billingType: 'CREDIT_CARD', value: 35 }

test('dias grátis para assinante: adia a cobrança já gerada e a próxima da assinatura', async () => {
    state.remoteSubscription = { id: 'sub_1', nextDueDate: '2099-02-10' }
    state.subscriptionPayments = [{ id: 'pay_paid', status: 'RECEIVED', dueDate: '2098-12-10', billingType: 'CREDIT_CARD', value: 35 }, PENDING_NEXT]

    const result = await service.postponeSubscriptionCharges('sub_1', 30)

    assert.equal(result.movedPayments, 1)
    // Filtered by subscription and status (not the 10-item default page).
    assert.deepEqual(called('asaas.listPayments').map(([, filters]) => filters), [
        { subscription: 'sub_1', status: 'OVERDUE' },
        { subscription: 'sub_1', status: 'PENDING' }
    ])
    assert.deepEqual(called('asaas.updatePayment').map((call) => call.slice(1)), [
        ['pay_next', { billingType: 'CREDIT_CARD', value: 35, dueDate: '2099-02-09' }]
    ])
    assert.deepEqual(called('asaas.updateSubscription')[0].slice(1), ['sub_1', { nextDueDate: '2099-03-12' }])

    // undo puts both dates back (used when NAVAL cannot save afterwards).
    calls.length = 0
    assert.deepEqual(await result.undo(), [])
    assert.deepEqual(called('asaas.updateSubscription')[0].slice(1), ['sub_1', { nextDueDate: '2099-02-10' }])
    assert.deepEqual(called('asaas.updatePayment')[0].slice(1), ['pay_next', { billingType: 'CREDIT_CARD', value: 35, dueDate: '2099-01-10' }])
})

test('dias grátis: cobrança vencida no Asaas recusa sem mudar nada', async () => {
    state.remoteSubscription = { id: 'sub_1', nextDueDate: '2099-02-10' }
    state.subscriptionPayments = [{ ...PENDING_NEXT, status: 'OVERDUE' }]

    await assert.rejects(service.postponeSubscriptionCharges('sub_1', 30), { message: 'FREE_DAYS_OVERDUE' })
    assert.equal(called('asaas.updatePayment').length + called('asaas.updateSubscription').length, 0)
})

test('dias grátis: falha no meio desfaz o que já mudou e avisa que nada mudou', async () => {
    state.remoteSubscription = { id: 'sub_1', nextDueDate: '2099-02-10' }
    state.subscriptionPayments = [PENDING_NEXT]
    state.asaasErrors.updateSubscription = new Error('ASAAS_REQUEST_FAILED')

    await assert.rejects(service.postponeSubscriptionCharges('sub_1', 30), { message: 'FREE_DAYS_ASAAS_FAILED' })
    // Moved, then put back.
    assert.deepEqual(called('asaas.updatePayment').map(([, , body]) => body.dueDate), ['2099-02-09', '2099-01-10'])
})

test('dias grátis: se nem o desfazer funciona, avisa que ficou pela metade', async () => {
    state.remoteSubscription = { id: 'sub_1', nextDueDate: '2099-02-10' }
    state.subscriptionPayments = [PENDING_NEXT]
    state.asaasErrors.updateSubscription = new Error('ASAAS_REQUEST_FAILED')
    state.asaasErrors.updatePayment = new Error('ASAAS_UNAVAILABLE')
    state.failPaymentOnly = 'pay_next:2099-01-10'

    await assert.rejects(service.postponeSubscriptionCharges('sub_1', 30), { message: 'FREE_DAYS_ASAAS_PARTIAL' })
})

test('dias grátis: falha ao ler o Asaas vira FREE_DAYS_ASAAS_FAILED sem mudar nada', async () => {
    state.asaasErrors.getSubscription = new Error('ASAAS_UNAVAILABLE')
    await assert.rejects(service.postponeSubscriptionCharges('sub_1', 30), { message: 'FREE_DAYS_ASAAS_FAILED' })
    assert.equal(called('asaas.updatePayment').length, 0)
})

test('dias grátis para pendente: apaga a assinatura sem pagamento, tolerando 404', async () => {
    state.subscriptionPayments = [{ ...PENDING_NEXT, billingType: 'PIX' }]
    await service.dropUnpaidSubscription('sub_1')
    assert.deepEqual(called('asaas.deleteSubscription').map(([, id]) => id), ['sub_1'])
})

test('dias grátis para pendente que acabou de pagar: recusa e não apaga a assinatura', async () => {
    state.subscriptionPayments = [{ ...PENDING_NEXT, status: 'CONFIRMED' }]
    await assert.rejects(service.dropUnpaidSubscription('sub_1'), { message: 'FREE_DAYS_ALREADY_PAID' })
    assert.equal(called('asaas.deleteSubscription').length, 0)
})

test('checkout anual cria assinatura de R$ 315 com ciclo anual e grava o plano', async () => {
    await service.startCheckout('token', { id: 'user-1', email: 'dono@example.com' }, { cpfCnpj: '52998224725', billingType: 'PIX', plan: 'yearly' })

    const subscription = called('asaas.createSubscription')[0][1]
    assert.equal(subscription.value, 315)
    assert.equal(subscription.cycle, 'YEARLY')
    assert.match(subscription.description, /anual/)
    assert.equal(called('store.replace')[0][3].plan, 'yearly')
})

test('reativação com cartão no plano semestral manda valor e ciclo do plano ao Checkout', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: true })
    await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD', plan: 'semiannual' })

    const checkout = called('asaas.createCheckout')[0][1]
    assert.equal(checkout.items[0].value, 175)
    assert.deepEqual(checkout.subscription, { cycle: 'SEMIANNUALLY', nextDueDate: '2099-01-10' })
})

test('status mostra o plano e o preço dele', async () => {
    state.row = ownerRow({ status: 'exempt', has_access: true, plan: 'semiannual' })
    const billing = await service.getBilling('token')
    assert.equal(billing.plan, 'semiannual')
    assert.equal(billing.price, '175.00')

    state.row = ownerRow({ status: 'exempt', has_access: true })
    assert.equal((await service.getBilling('token')).plan, 'monthly')
})

test('trocar de plano atualiza a assinatura no Asaas a partir da próxima cobrança e grava o plano', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: true, plan: 'monthly' })
    state.ids = { asaas_subscription_id: 'sub_1', asaas_customer_id: 'cus_1' }
    state.remoteSubscription = { id: 'sub_1', value: 315, cycle: 'YEARLY' }

    await service.changePlan('token', 'user-1', 'yearly')

    const [, id, changes] = called('asaas.updateSubscription')[0]
    assert.equal(id, 'sub_1')
    assert.equal(changes.value, 315)
    assert.equal(changes.cycle, 'YEARLY')
    assert.equal(changes.updatePendingPayments, true)
    assert.equal(changes.nextDueDate, undefined)
    assert.deepEqual(called('store.update')[0], ['store.update', SHOP, { plan: 'yearly' }])
    const [, email] = called('email.contract')[0]
    assert.equal(email.planChange, true)
    assert.equal(email.plan, 'yearly')
    assert.equal(email.customerId, 'cus_1')
    assert.equal(email.nextChargeOn, '2099-01-10')
    assert.equal(called('asaas.createSubscription').length, 0)
    assert.equal(called('asaas.refundPayment').length, 0)
})

test('se o Asaas não confirmar a troca, volta o plano antigo e não grava nada', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: true, plan: 'monthly' })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.remoteSubscription = { id: 'sub_1', value: 35, cycle: 'YEARLY' }

    await assert.rejects(service.changePlan('token', 'user-1', 'yearly'), { message: 'PLAN_CHANGE_FAILED' })

    const updates = called('asaas.updateSubscription')
    assert.equal(updates.length, 2)
    assert.equal(updates[1][2].value, 35)
    assert.equal(updates[1][2].cycle, 'MONTHLY')
    assert.equal(called('store.update').length, 0)
    assert.equal(called('email.contract').length, 0)
})

test('se o banco falhar depois da troca, desfaz no Asaas', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: true, plan: 'yearly' })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.remoteSubscription = { id: 'sub_1', value: 35, cycle: 'MONTHLY' }
    state.storeError = new Error('BILLING_WRITE_FAILED')

    await assert.rejects(service.changePlan('token', 'user-1', 'monthly'), { message: 'PLAN_CHANGE_FAILED' })
    const updates = called('asaas.updateSubscription')
    assert.equal(updates.at(-1)[2].cycle, 'YEARLY')
    assert.equal(updates.at(-1)[2].value, 315)
})

test('troca de plano só com assinatura ativa, com assinatura no Asaas e para outro plano', async () => {
    state.ids = { asaas_subscription_id: 'sub_1' }
    for (const status of ['past_due', 'canceled', 'trial', 'pending', 'exempt']) {
        state.row = ownerRow({ status, has_access: true, plan: 'monthly' })
        await assert.rejects(service.changePlan('token', 'user-1', 'yearly'), { message: 'PLAN_CHANGE_NOT_ALLOWED' })
    }
    state.row = ownerRow({ status: 'active', has_access: true, plan: 'yearly' })
    await assert.rejects(service.changePlan('token', 'user-1', 'yearly'), { message: 'SAME_PLAN' })

    state.ids = {}
    state.row = ownerRow({ status: 'active', has_access: true, plan: 'monthly' })
    await assert.rejects(service.changePlan('token', 'user-1', 'yearly'), { message: 'PLAN_CHANGE_NOT_ALLOWED' })
    assert.equal(called('asaas.updateSubscription').length, 0)
})

test('pagamento anual confirmado pelo webhook libera 12 meses', async () => {
    state.storedRow = { barbershop_id: SHOP, status: 'active', current_period_end: '2026-12-10', billing_type: 'PIX', plan: 'yearly', asaas_customer_id: 'cus_1' }
    await service.handleWebhookEvent({ id: 'evt_y', event: 'PAYMENT_RECEIVED', paymentId: 'pay_y', subscriptionId: 'sub_1', dueDate: '2026-12-10', billingType: 'PIX', value: 315 })

    assert.equal(called('store.update')[0][2].current_period_end, '2027-12-10')
})

test('cartão cadastrado no Checkout anual grava o plano anual', async () => {
    state.storedRow = null
    state.remoteSubscription = { id: 'sub_chk', customer: 'cus_1', billingType: 'CREDIT_CARD', cycle: 'YEARLY', checkoutSession: 'chk_1', nextDueDate: '2027-01-10' }
    state.checkoutRow = { barbershop_id: SHOP, status: 'canceled', current_period_end: '2027-01-10', plan: 'monthly', asaas_checkout_id: 'chk_1' }

    await service.handleWebhookEvent({ id: 'evt_c', event: 'SUBSCRIPTION_CREATED', paymentId: null, subscriptionId: 'sub_chk', dueDate: null, billingType: null, value: null })

    assert.equal(writtenPatches()[0].plan, 'yearly')
    assert.equal(called('email.contract')[0][1].plan, 'yearly')
})

test('status lê todas as cobranças da assinatura filtrando por ela (não só a 1ª página)', async () => {
    state.row = ownerRow({ status: 'past_due', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: true })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.subscriptionPayments = [{ id: 'pay_late', status: 'OVERDUE', invoiceUrl: 'https://asaas.test/i/late' }]

    const billing = await service.getBilling('token')

    assert.deepEqual(called('asaas.listPayments')[0][1], { subscription: 'sub_1', status: undefined })
    assert.equal(billing.invoiceUrl, 'https://asaas.test/i/late')
})

test('Pix ativo mostra a próxima cobrança em aberto com o vencimento', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, billing_type: 'PIX', current_period_end: '2099-01-10', has_asaas_subscription: true, plan: 'semiannual' })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.subscriptionPayments = [
        { id: 'pay_later', status: 'PENDING', dueDate: '2099-07-10', invoiceUrl: 'https://asaas.test/i/later' },
        { id: 'pay_next', status: 'PENDING', dueDate: '2099-01-10', invoiceUrl: 'https://asaas.test/i/next' }
    ]

    const billing = await service.getBilling('token')

    assert.equal(billing.invoiceUrl, 'https://asaas.test/i/next')
    assert.equal(billing.invoiceDueDate, '2099-01-10')
    assert.equal(called('store.update').length, 0)
})

test('cartão ativo não consulta o Asaas ao abrir o status', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, billing_type: 'CREDIT_CARD', current_period_end: '2099-01-10', has_asaas_subscription: true })
    const billing = await service.getBilling('token')
    assert.equal(billing.invoiceUrl, null)
    assert.equal(called('asaas.listPayments').length, 0)
})

test('com cobrança vencida, ela vem antes da próxima', async () => {
    state.row = ownerRow({ status: 'past_due', has_access: true, billing_type: 'PIX', current_period_end: '2099-01-10', has_asaas_subscription: true })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.subscriptionPayments = [
        { id: 'pay_next', status: 'PENDING', dueDate: '2099-01-10', invoiceUrl: 'https://asaas.test/i/next' },
        { id: 'pay_late', status: 'OVERDUE', dueDate: '2098-12-10', invoiceUrl: 'https://asaas.test/i/late' }
    ]
    const billing = await service.getBilling('token')
    assert.equal(billing.invoiceUrl, 'https://asaas.test/i/late')
    assert.equal(billing.invoiceDueDate, '2098-12-10')
})

test('refazer o checkout com um Pix já pago (webhook atrasado) aplica o pagamento e não cobra de novo', async () => {
    state.row = ownerRow({ status: 'pending', has_access: false, has_asaas_subscription: true })
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_old' }
    state.subscriptionPayments = [{ id: 'pay_paid', status: 'RECEIVED', dueDate: '2026-12-08', billingType: 'PIX', value: 35 }]
    state.storedRow = { barbershop_id: SHOP, status: 'pending', current_period_end: null, plan: 'monthly', asaas_customer_id: 'cus_1' }

    await assert.rejects(service.startCheckout('token', { id: 'user-1', email: 'dono@example.com' }, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD' }),
        { message: 'PAYMENT_ALREADY_RECEIVED' })

    assert.equal(called('asaas.deleteSubscription').length, 0)
    assert.equal(called('asaas.createSubscription').length, 0)
    assert.equal(called('store.update')[0][2].status, 'active')
    assert.equal(called('store.update')[0][2].current_period_end, '2027-01-08')
})

test('se não der para ler as cobranças no Asaas, o checkout não apaga a assinatura antiga', async () => {
    state.row = ownerRow({ status: 'pending', has_access: false, has_asaas_subscription: true })
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_old' }
    state.asaasErrors.listPayments = new Error('ASAAS_UNAVAILABLE')

    await assert.rejects(service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' }), { message: 'ASAAS_UNAVAILABLE' })
    assert.equal(called('asaas.deleteSubscription').length, 0)
})

test('em atraso e ainda na tolerância, pode trocar a forma de pagamento e continua em atraso até pagar', async () => {
    state.row = ownerRow({ status: 'past_due', has_access: true, billing_type: 'CREDIT_CARD', current_period_end: '2026-12-05', has_asaas_subscription: true })
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_old' }
    state.subscriptionPayments = [{ id: 'pay_late', status: 'OVERDUE', dueDate: '2026-12-05', billingType: 'CREDIT_CARD', value: 35, invoiceUrl: 'https://asaas.test/i/late' }]

    await service.startCheckout('token', { id: 'user-1', email: 'dono@example.com' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.equal(called('asaas.deleteSubscription')[0][1], 'sub_old')
    assert.equal(called('asaas.createSubscription')[0][1].billingType, 'PIX')
    assert.equal(called('asaas.createSubscription')[0][1].nextDueDate, service.fortalezaToday())
    const patch = called('store.replace')[0][3]
    assert.equal(patch.status, 'past_due')
    assert.equal(patch.billing_type, 'PIX')
})

test('o e-mail de contratação sai depois de gravar o evento do webhook', async () => {
    state.storedRow = { barbershop_id: SHOP, status: 'pending', current_period_end: null, billing_type: 'PIX', plan: 'monthly', asaas_customer_id: 'cus_1' }
    await service.handleWebhookEvent({ id: 'evt_order', event: 'PAYMENT_RECEIVED', paymentId: 'pay_1', subscriptionId: 'sub_1', dueDate: '2026-12-08', billingType: 'PIX', value: 35 })

    const names = calls.map(([name]) => name)
    assert.ok(names.indexOf('store.record') < names.indexOf('email.contract'))
    assert.ok(called('email.contract')[0][1].asaas)
})

test('Marcar ativa: perdoa só o que já venceu; a mensalidade seguinte já gerada fica e vira o fim do acesso', async () => {
    state.remoteSubscription = { id: 'sub_1', nextDueDate: '2027-02-03' }
    state.subscriptionPayments = [
        { id: 'pay_overdue', status: 'OVERDUE', dueDate: '2026-12-03', billingType: 'PIX', value: 35 },
        { id: 'pay_next', status: 'PENDING', dueDate: '2027-01-03', billingType: 'PIX', value: 35 },
        { id: 'pay_paid', status: 'RECEIVED', dueDate: '2026-11-03', billingType: 'PIX', value: 35 }
    ]

    const result = await service.forgiveDueCharges('sub_1', '2026-12-13')

    assert.deepEqual(result, { canceled: 1, nextChargeOn: '2027-01-03' })
    assert.deepEqual(called('asaas.deletePayment').map(([, id]) => id), ['pay_overdue'])
})

test('Marcar ativa: sem cobrança futura gerada, o fim do acesso é a próxima da assinatura', async () => {
    state.remoteSubscription = { id: 'sub_1', nextDueDate: '2027-01-03' }
    state.subscriptionPayments = [{ id: 'pay_overdue', status: 'OVERDUE', dueDate: '2026-12-03', billingType: 'PIX', value: 35 }]
    assert.deepEqual(await service.forgiveDueCharges('sub_1', '2026-12-13'), { canceled: 1, nextChargeOn: '2027-01-03' })
})

test('Marcar ativa: falha no meio avisa que ficou pela metade; 404 não conta como cancelada', async () => {
    state.remoteSubscription = { id: 'sub_1', nextDueDate: '2027-01-03' }
    state.subscriptionPayments = [
        { id: 'pay_a', status: 'OVERDUE', dueDate: '2026-11-03', billingType: 'PIX', value: 35 },
        { id: 'pay_b', status: 'OVERDUE', dueDate: '2026-12-03', billingType: 'PIX', value: 35 }
    ]
    state.asaasErrors.deletePayment = new Error('ASAAS_UNAVAILABLE')
    state.failDeleteId = 'pay_b'
    await assert.rejects(service.forgiveDueCharges('sub_1', '2026-12-13'), { message: 'ADMIN_ACTIVE_ASAAS_PARTIAL' })

    state.failDeleteId = 'pay_a'
    await assert.rejects(service.forgiveDueCharges('sub_1', '2026-12-13'), { message: 'ADMIN_ACTIVE_ASAAS_FAILED' })

    state.asaasErrors.deletePayment = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 404 } })
    state.failDeleteId = 'pay_a'
    assert.deepEqual(await service.forgiveDueCharges('sub_1', '2026-12-13'), { canceled: 1, nextChargeOn: '2027-01-03' })
})

test('Marcar ativa: cobrança que vence hoje não é apagada (o dono pode estar pagando)', async () => {
    state.remoteSubscription = { id: 'sub_1', nextDueDate: '2027-01-13' }
    state.subscriptionPayments = [{ id: 'pay_today', status: 'PENDING', dueDate: '2026-12-13', billingType: 'PIX', value: 35 }]
    assert.deepEqual(await service.forgiveDueCharges('sub_1', '2026-12-13'), { canceled: 0, nextChargeOn: '2026-12-13' })
    assert.equal(called('asaas.deletePayment').length, 0)
})

test('Marcar ativa: assinatura que já não existe no Asaas não trava a reativação', async () => {
    state.asaasErrors.getSubscription = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 404 } })
    assert.deepEqual(await service.forgiveDueCharges('sub_1', '2026-12-13'), { canceled: 0, nextChargeOn: null })
})

test('Marcar ativa: sem cobrança configurada não mexe em nada', async () => {
    state.configured = false
    assert.deepEqual(await service.forgiveDueCharges('sub_1', '2026-12-13'), { canceled: 0, nextChargeOn: null })
    assert.equal(calls.filter(([name]) => name.startsWith('asaas.')).length, 0)
})

test('admin cancela/isenta: para a assinatura no Asaas, tolerando 404', async () => {
    await service.stopRemoteSubscription('sub_1')
    assert.deepEqual(called('asaas.deleteSubscription').map(([, id]) => id), ['sub_1'])
    state.asaasErrors.deleteSubscription = new Error('ASAAS_UNAVAILABLE')
    await assert.rejects(service.stopRemoteSubscription('sub_1'), { message: 'ADMIN_STOP_ASAAS_FAILED' })
})

test('confirmação de contrato perdoado: manda em segundo plano com a próxima cobrança', async () => {
    service.sendForgivenContractConfirmation({ customerId: 'cus_1', billingType: 'PIX', plan: 'monthly', nextChargeOn: '2027-01-04' })
    await new Promise((resolve) => setImmediate(resolve))
    const [, args] = called('email.contract')[0]
    assert.equal(args.customerId, 'cus_1')
    assert.equal(args.billingType, 'PIX')
    assert.equal(args.nextChargeOn, '2027-01-04')
})

test('confirmação de contrato perdoado: sem cobrança configurada, não manda nada', async () => {
    state.configured = false
    service.sendForgivenContractConfirmation({ customerId: 'cus_1', billingType: 'PIX', plan: 'monthly', nextChargeOn: '2027-01-04' })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(called('email.contract').length, 0)
})

test('troca de plano com a mensalidade já gerada move a cobrança seguinte para o ciclo novo (sem cobrar o anual duas vezes)', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: true, plan: 'monthly' })
    state.ids = { asaas_subscription_id: 'sub_1', asaas_customer_id: 'cus_1' }
    state.subscriptionPayments = [{ id: 'pay_next', status: 'PENDING', dueDate: '2099-01-10', billingType: 'PIX', value: 35 }]
    // Asaas after the change: yearly price on the generated charge, next one a year later.
    state.remoteSubscription = { id: 'sub_1', value: 315, cycle: 'YEARLY', nextDueDate: '2100-01-10' }

    await service.changePlan('token', 'user-1', 'yearly')

    const [, , changes] = called('asaas.updateSubscription')[0]
    assert.equal(changes.nextDueDate, '2100-01-10')
    assert.equal(changes.updatePendingPayments, true)
    assert.deepEqual(called('store.update')[0][2], { plan: 'yearly' })
})

test('troca de plano: anual para mensal com cobrança gerada volta a cobrar todo mês', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: true, plan: 'yearly' })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.subscriptionPayments = [{ id: 'pay_next', status: 'PENDING', dueDate: '2099-01-10', billingType: 'PIX', value: 315 }]
    state.remoteSubscription = { id: 'sub_1', value: 35, cycle: 'MONTHLY', nextDueDate: '2099-02-10' }

    await service.changePlan('token', 'user-1', 'monthly')

    assert.equal(called('asaas.updateSubscription')[0][2].nextDueDate, '2099-02-10')
})

test('troca de plano: falha depois de o Asaas aplicar desfaz e avisa que nada mudou', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: true, plan: 'monthly' })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.remoteSubscription = { id: 'sub_1', value: 315, cycle: 'YEARLY' }
    state.failNextUpdate = new Error('ASAAS_UNAVAILABLE')

    await assert.rejects(service.changePlan('token', 'user-1', 'yearly'), { message: 'PLAN_CHANGE_FAILED' })

    const updates = called('asaas.updateSubscription')
    assert.equal(updates.at(-1)[2].cycle, 'MONTHLY')
    assert.equal(called('store.update').length, 0)
})

test('troca de plano: se nem o desfazer funcionar, pede para conferir antes de repetir', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: true, plan: 'monthly' })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.remoteSubscription = { id: 'sub_1', value: 315, cycle: 'YEARLY' }
    state.asaasErrors.updateSubscription = new Error('ASAAS_UNAVAILABLE')
    const originalError = console.error
    console.error = () => {}
    try {
        await assert.rejects(service.changePlan('token', 'user-1', 'yearly'), { message: 'PLAN_CHANGE_UNCERTAIN' })
    } finally {
        console.error = originalError
    }
})

test('checkout de cartão abandonado (mais de 60 min) não fica "em confirmação" para sempre', async () => {
    state.row = ownerRow({ status: 'trial', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_checkout_id: 'chk_1', asaas_checkout_created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString() }
    assert.equal((await service.getBilling('token')).cardPending, false)
})

test('cartão já cadastrado num checkout anterior: liga a assinatura dele em vez de criar outra (sem cobrança em dobro)', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_checkout_id: 'chk_done' }
    state.asaasErrors.cancelCheckout = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 400 } })
    state.barbershopSubscriptions = [{ id: 'sub_card', customer: 'cus_c', billingType: 'CREDIT_CARD', cycle: 'MONTHLY', checkoutSession: 'chk_done', nextDueDate: '2099-01-10' }]

    for (const billingType of ['CREDIT_CARD', 'PIX']) {
        calls.length = 0
        await assert.rejects(service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType }), { message: 'CARD_ALREADY_REGISTERED' })
        // Linked only if the row still points at that checkout (the webhook may link it too).
        const [, , expected, patch] = called('store.replaceCheckout')[0]
        assert.equal(expected, 'chk_done', billingType)
        assert.equal(patch.asaas_subscription_id, 'sub_card', billingType)
        assert.equal(called('asaas.createCheckout').length + called('asaas.createSubscription').length, 0, billingType)
    }
})

test('checkout fechado sem assinatura criada (expirou) segue normalmente', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_checkout_id: 'chk_expired' }
    state.asaasErrors.cancelCheckout = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 400 } })
    state.barbershopSubscriptions = []

    const result = await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD' })

    assert.equal(result.checkoutUrl, 'https://asaas.test/checkout/chk_new')
    assert.equal(called('store.replaceCheckout')[0][2], 'chk_expired')
})

test('dois cliques no cartão: quem perde a corrida cancela o próprio checkout', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10' })
    state.ids = {}
    state.lostCheckoutRace = true

    await assert.rejects(service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD' }), { message: 'CHECKOUT_IN_PROGRESS' })
    assert.deepEqual(called('asaas.cancelCheckout').map(([, id]) => id), ['chk_new'])
})

test('desistência e exclusão de conta param também a assinatura criada por um checkout já concluído', async () => {
    state.row = ownerRow({ status: 'trial', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_checkout_id: 'chk_done' }
    state.asaasErrors.cancelCheckout = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 400 } })
    state.barbershopSubscriptions = [{ id: 'sub_card', checkoutSession: 'chk_done' }]

    await service.stopBillingForAccountDeletion('token')

    assert.deepEqual(called('asaas.deleteSubscription').map(([, id]) => id), ['sub_card'])
})

test('ativa sem assinatura no Asaas (liberada pelo admin) pode assinar, cobrando só no fim do período', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: false })

    const result = await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.deepEqual(result, { checkoutUrl: null })
    assert.equal(called('asaas.createSubscription')[0][1].nextDueDate, '2099-01-10')
    assert.equal(called('store.replace')[0][3].status, 'active')
    assert.equal((await service.getBilling('token')).needsSubscription, true)
})

test('ativa sem assinatura: o checkout de cartão dela é ligado quando o Asaas avisa', async () => {
    state.storedRow = null
    state.remoteSubscription = { id: 'sub_chk', customer: 'cus_chk', billingType: 'CREDIT_CARD', checkoutSession: 'chk_1' }
    state.checkoutRow = { barbershop_id: SHOP, status: 'active', current_period_end: '2026-12-29', asaas_checkout_id: 'chk_1', asaas_subscription_id: null }
    assert.equal((await service.handleWebhookEvent({ ...PAID, id: 'evt_unbilled' })).applied, true)
    assert.equal(writtenPatches()[0].asaas_subscription_id, 'sub_chk')
})

test('ativa com assinatura no Asaas continua sem poder assinar de novo', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: true })
    await assert.rejects(service.startCheckout('token', { id: 'u' }, { cpfCnpj: '52998224725', billingType: 'PIX' }), { message: 'ALREADY_SUBSCRIBED' })
})

test('pagamento aplicado pela tela e pelo webhook ao mesmo tempo manda um único e-mail de contratação', async () => {
    // The webhook read 'pending', but the status poll already activated the row.
    state.storedRow = { barbershop_id: SHOP, status: 'pending', current_period_end: null, billing_type: 'PIX', asaas_customer_id: 'cus_1', plan: 'monthly' }
    state.statusRace = { barbershop_id: SHOP, status: 'active', current_period_end: '2027-01-11', billing_type: 'PIX', asaas_customer_id: 'cus_1', plan: 'monthly' }

    await service.handleWebhookEvent({ id: 'evt_race', event: 'PAYMENT_RECEIVED', paymentId: 'pay_1', subscriptionId: 'sub_1', dueDate: '2026-12-11', billingType: 'PIX', value: 35 })
    await new Promise((resolve) => setImmediate(resolve))

    assert.equal(called('store.updateIfStatus.lost').length, 1)
    assert.equal(called('email.contract').length, 0)
})

test('refazer checkout com pagamento já aplicado antes (sem novo efeito) deixa pagar de novo', async () => {
    state.row = ownerRow({ status: 'past_due', has_access: false, current_period_end: '2026-10-01', has_asaas_subscription: true })
    state.ids = { asaas_customer_id: 'cus_old', asaas_subscription_id: 'sub_old' }
    state.payments = { data: [{ id: 'pay_old', status: 'RECEIVED', dueDate: '2026-11-01', billingType: 'PIX', value: 35 }] }
    state.subscriptionPayments = state.payments.data
    state.processed = true

    const result = await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.ok(result)
    assert.equal(called('asaas.createSubscription').length, 1)
})

test('pagamento já aplicado pela consulta da tela um instante antes: não apaga a assinatura paga', async () => {
    const stale = ownerRow({ status: 'past_due', has_access: true, current_period_end: '2026-12-01', has_asaas_subscription: true })
    state.row = stale
    // First read: the stale row; the fresh read: already active (the poll applied the payment).
    state.rowQueue = [stale, ownerRow({ status: 'active', has_access: true, current_period_end: '2027-01-01', has_asaas_subscription: true })]
    state.ids = { asaas_customer_id: 'cus_1', asaas_subscription_id: 'sub_paid' }
    state.subscriptionPayments = [{ id: 'pay_1', status: 'RECEIVED', dueDate: '2026-12-01', billingType: 'PIX', value: 35 }]
    state.processed = true

    await assert.rejects(service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' }), { message: 'PAYMENT_ALREADY_RECEIVED' })
    assert.equal(called('asaas.deleteSubscription').length, 0)
    assert.equal(called('asaas.createSubscription').length, 0)
})

test('cancelar com cartão sendo cadastrado para o checkout e esquece ele (o aviso do Asaas não desfaz o cancelamento)', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2099-01-10', has_asaas_subscription: false })
    state.ids = { asaas_checkout_id: 'chk_1', asaas_checkout_created_at: new Date().toISOString() }

    await service.cancelSubscription('token', 'user-1')

    assert.deepEqual(called('asaas.cancelCheckout').map(([, id]) => id), ['chk_1'])
    const patch = called('store.update').at(-1)[2]
    assert.equal(patch.status, 'canceled')
    assert.equal(patch.asaas_checkout_id, null)
})

test('ativa sem cobrança e ainda na tolerância: ao assinar continua com acesso até pagar', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2020-01-01', has_asaas_subscription: false })

    await service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' })

    assert.equal(called('store.replace')[0][3].status, 'active')
    assert.equal(called('asaas.createSubscription')[0][1].nextDueDate, service.fortalezaToday())
})

test('checkout que o Asaas diz não existir (404) também é procurado: sem segunda assinatura', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_checkout_id: 'chk_gone' }
    state.asaasErrors.cancelCheckout = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 404 } })
    state.barbershopSubscriptions = [{ id: 'sub_card', customer: 'cus_c', billingType: 'CREDIT_CARD', cycle: 'MONTHLY', checkoutSession: 'chk_gone' }]

    await assert.rejects(service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' }), { message: 'CARD_ALREADY_REGISTERED' })
    assert.equal(called('asaas.createSubscription').length, 0)
})

test('admin: checkout expirado que foi concluído é ligado antes dos dias grátis; o que não foi é esquecido', async () => {
    const old = new Date(Date.now() - 2 * 3600 * 1000).toISOString()
    state.asaasErrors.cancelCheckout = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 400 } })
    state.barbershopSubscriptions = [{ id: 'sub_card', customer: 'cus_c', billingType: 'CREDIT_CARD', cycle: 'MONTHLY', checkoutSession: 'chk_done' }]
    assert.equal(await service.settleStaleCheckout(SHOP, { status: 'trial', asaas_checkout_id: 'chk_done', asaas_checkout_created_at: old }), 'linked')

    state.barbershopSubscriptions = []
    calls.length = 0
    assert.equal(await service.settleStaleCheckout(SHOP, { status: 'trial', asaas_checkout_id: 'chk_old', asaas_checkout_created_at: old }), 'cleared')
    assert.deepEqual(called('store.replaceCheckout')[0][3], { asaas_checkout_id: null, asaas_checkout_created_at: null })

    // Still open: nothing to settle.
    assert.equal(await service.settleStaleCheckout(SHOP, { status: 'trial', asaas_checkout_id: 'chk_new', asaas_checkout_created_at: new Date().toISOString() }), 'none')
})

test('webhook que perde a corrida três vezes não é registrado (o Asaas reenvia depois)', async () => {
    state.storedRow = { barbershop_id: SHOP, status: 'pending', current_period_end: null, billing_type: 'PIX', asaas_customer_id: 'cus_1', plan: 'monthly' }
    state.alwaysLoseStatusRace = true
    await assert.rejects(service.handleWebhookEvent({ id: 'evt_conflict', event: 'PAYMENT_RECEIVED', paymentId: 'pay_1', subscriptionId: 'sub_1', dueDate: '2026-12-11', billingType: 'PIX', value: 35 }),
        { message: 'BILLING_WRITE_CONFLICT' })
    assert.equal(called('store.record').length, 0)
})

test('webhook: o checkout já foi ligado por outro caminho → não liga de novo nem manda outro e-mail', async () => {
    state.storedRow = null
    state.remoteSubscription = { id: 'sub_chk', customer: 'cus_chk', billingType: 'CREDIT_CARD', checkoutSession: 'chk_1' }
    state.checkoutRow = { barbershop_id: SHOP, status: 'canceled', current_period_end: '2026-12-29', asaas_checkout_id: 'chk_1' }
    state.lostCheckoutRace = true
    await service.handleWebhookEvent({ id: 'evt_twice', event: 'SUBSCRIPTION_CREATED', paymentId: null, subscriptionId: 'sub_chk', dueDate: null })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(called('email.contract').length, 0)
})

test('pagamento chegando durante um cancelamento não reativa a assinatura', async () => {
    // The webhook read 'active'; the owner's cancel saved 'canceled' meanwhile.
    state.storedRow = { barbershop_id: SHOP, status: 'active', current_period_end: '2026-12-10', billing_type: 'CREDIT_CARD', plan: 'monthly' }
    state.statusRace = { barbershop_id: SHOP, status: 'canceled', current_period_end: '2026-12-10', billing_type: 'CREDIT_CARD', plan: 'monthly' }

    await service.handleWebhookEvent({ id: 'evt_renew', event: 'PAYMENT_CONFIRMED', paymentId: 'pay_r', subscriptionId: 'sub_1', dueDate: '2026-12-10', billingType: 'CREDIT_CARD', value: 35 })

    // Re-evaluated on the canceled row: the paid month counts, the status stays canceled.
    assert.equal(writtenPatches().at(-1).status, 'canceled')
})

test('ativa com período vencido (na tolerância) mostra a cobrança em aberto, mesmo no cartão', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2020-01-01', has_asaas_subscription: true, billing_type: 'CREDIT_CARD' })
    state.ids = { asaas_subscription_id: 'sub_1' }
    state.subscriptionPayments = [{ id: 'pay_1', status: 'PENDING', dueDate: '2020-01-01', invoiceUrl: 'https://asaas.test/i/pay_1' }]
    assert.equal((await service.getBilling('token')).invoiceUrl, 'https://asaas.test/i/pay_1')
})

test('ativa sem cobrança na tolerância que assina recebe a confirmação do contrato', async () => {
    state.row = ownerRow({ status: 'active', has_access: true, current_period_end: '2020-01-01', has_asaas_subscription: false })
    await service.startCheckout('token', { id: 'user-1', email: 'dono@example.com' }, { cpfCnpj: '52998224725', billingType: 'PIX' })
    assert.equal(called('email.contract').length, 1)
})

test('checkout fechado sem nada criado é esquecido na hora (um erro depois não deixa "confirmando cartão")', async () => {
    state.row = ownerRow({ status: 'trial', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_checkout_id: 'chk_old' }
    state.asaasErrors.cancelCheckout = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 400 } })
    state.barbershopSubscriptions = []
    state.asaasErrors.createCustomer = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 400 } })

    await assert.rejects(service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'PIX' }), { message: 'PAYMENT_DATA_REJECTED' })
    assert.deepEqual(called('store.replaceCheckout')[0].slice(2), ['chk_old', { asaas_checkout_id: null, asaas_checkout_created_at: null }])
})

test('dias grátis para ex-cliente cancelado: assinatura já apagada não bloqueia', async () => {
    state.remoteSubscription = { id: 'sub_old', deleted: true }
    state.subscriptionPayments = [{ id: 'pay_old', status: 'RECEIVED', dueDate: '2026-06-01', billingType: 'PIX', value: 35 }]
    await service.dropUnpaidSubscription('sub_old', { status: 'canceled', current_period_end: '2026-07-01' })
    assert.equal(called('asaas.deleteSubscription').length, 0)
})

test('dias grátis: pagamento antigo já contado não bloqueia; só um ainda não aplicado bloqueia', async () => {
    state.remoteSubscription = { id: 'sub_1' }
    state.subscriptionPayments = [{ id: 'pay_old', status: 'RECEIVED', dueDate: '2026-06-01', billingType: 'PIX', value: 35 }]
    await service.dropUnpaidSubscription('sub_1', { status: 'pending', current_period_end: '2026-07-01' })
    assert.deepEqual(called('asaas.deleteSubscription').map(([, id]) => id), ['sub_1'])

    calls.length = 0
    state.subscriptionPayments = [{ id: 'pay_new', status: 'CONFIRMED', dueDate: '2026-12-10', billingType: 'PIX', value: 35 }]
    await assert.rejects(service.dropUnpaidSubscription('sub_1', { status: 'pending', current_period_end: null }), { message: 'FREE_DAYS_ALREADY_PAID' })
})

test('reativação no cartão: se o checkout antigo não pôde ser esquecido (cartão ligado agora), não grava outro', async () => {
    state.row = ownerRow({ status: 'canceled', has_access: true, current_period_end: '2099-01-10' })
    state.ids = { asaas_checkout_id: 'chk_x' }
    state.asaasErrors.cancelCheckout = Object.assign(new Error('ASAAS_REQUEST_FAILED'), { cause: { status: 400 } })
    state.barbershopSubscriptions = []
    state.lostCheckoutRace = true

    await assert.rejects(service.startCheckout('token', { id: 'user-1' }, { cpfCnpj: '52998224725', billingType: 'CREDIT_CARD' }), { message: 'CHECKOUT_IN_PROGRESS' })
    assert.equal(called('asaas.createCheckout').length, 0)
})

test('indicação: pagamento guarda o valor, estorno tira, e falha nunca derruba o webhook', async () => {
    const paid = { id: 'evt_ref', event: 'PAYMENT_CONFIRMED', paymentId: 'pay_ref', subscriptionId: 'sub_1', dueDate: '2026-12-10', billingType: 'PIX', value: 35 }
    state.storedRow = { barbershop_id: 'shop-1', status: 'active', current_period_end: '2026-12-10', plan: 'monthly' }

    await service.handleWebhookEvent(paid)
    assert.deepEqual(called('store.referralPayment'), [['store.referralPayment', 'shop-1', 'pay_ref', 35]])

    await service.handleWebhookEvent({ ...paid, id: 'evt_none', value: null })
    await service.handleWebhookEvent({ ...paid, id: 'evt_due', event: 'PAYMENT_OVERDUE' })
    assert.equal(called('store.referralPayment').length, 1)

    // The subscription may already have been replaced: the payment id is enough.
    state.storedRow = null
    await service.handleWebhookEvent({ ...paid, id: 'evt_back', event: 'PAYMENT_REFUNDED' })
    assert.deepEqual(called('store.referralReversal'), [['store.referralReversal', 'pay_ref']])

    state.storedRow = { barbershop_id: 'shop-1', status: 'active', current_period_end: '2026-12-10', plan: 'monthly' }
    state.referralError = new Error('BILLING_WRITE_FAILED')
    assert.equal((await service.handleWebhookEvent({ ...paid, id: 'evt_fail' })).duplicate, false)
    assert.deepEqual(called('store.record').at(-1), ['store.record', 'evt_fail'])
})
