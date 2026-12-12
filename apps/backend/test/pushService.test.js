import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const calls = []
let rpcError = null
let row = null
let configured = true
let sendOutcome = 'sent'

mock.module('../src/config/supabase.js', {
    namedExports: {
        createUserClient: (token) => ({
            rpc: async (name, args) => { calls.push(['rpc', token, name, args]); return { error: rpcError } },
            from: () => ({
                select() { return this },
                eq(column, value) { calls.push(['eq', column, value]); return this },
                maybeSingle: async () => ({ data: row, error: null })
            })
        })
    }
})
mock.module('../src/config/push.js', {
    namedExports: { getPushConfig: () => (configured ? { publicKey: 'pub', privateKey: 'priv', subject: 'mailto:a@b.com' } : null) }
})
mock.module('../src/services/pushSender.js', {
    namedExports: { sendPush: async (config, device, message) => { calls.push(['send', device, message.title]); return sendOutcome } }
})

const { getPushPublicKey, savePushDevice, sendTestPush } = await import('../src/services/pushService.js')
after(() => mock.restoreAll())

const FCM = 'https://fcm.googleapis.com/fcm/send/abc'

beforeEach(() => {
    calls.length = 0
    rpcError = null
    row = { endpoint: FCM, p256dh: 'key', auth_secret: 'auth' }
    configured = true
    sendOutcome = 'sent'
})

test('salva o aparelho pela função do banco, com o JWT do dono', async () => {
    await savePushDevice('jwt', { endpoint: FCM, p256dh: 'key', auth: 'auth' }, 'UA'.repeat(200))
    const [, token, name, args] = calls[0]
    assert.equal(token, 'jwt')
    assert.equal(name, 'push_subscribe')
    assert.equal(args.p_endpoint, FCM)
    assert.equal(args.p_user_agent.length, 300)
})

test('sem VAPID não salva nem envia', async () => {
    configured = false
    assert.equal(getPushPublicKey(), null)
    await assert.rejects(savePushDevice('jwt', { endpoint: FCM, p256dh: 'k', auth: 'a' }), { message: 'PUSH_NOT_CONFIGURED' })
    await assert.rejects(sendTestPush('jwt', FCM), { message: 'PUSH_NOT_CONFIGURED' })
    assert.equal(calls.length, 0)
})

test('teste: envia só para um aparelho do próprio dono', async () => {
    await sendTestPush('jwt', FCM)
    assert.deepEqual(calls.find(([name]) => name === 'send'), ['send', { endpoint: FCM, p256dh: 'key', auth: 'auth' }, 'Notificações ativadas'])

    row = null
    await assert.rejects(sendTestPush('jwt', FCM), { message: 'PUSH_DEVICE_NOT_FOUND' })
})

test('teste: aparelho desativado pelo navegador é removido e avisado', async () => {
    sendOutcome = 'gone'
    await assert.rejects(sendTestPush('jwt', FCM), { message: 'PUSH_DEVICE_GONE' })
    assert.ok(calls.some(([, , name]) => name === 'push_unsubscribe'))
})

test('sem assinatura ativa o banco recusa (PT402) e vira SUBSCRIPTION_REQUIRED', async () => {
    rpcError = { code: 'PT402', message: 'SUBSCRIPTION_REQUIRED' }
    await assert.rejects(savePushDevice('jwt', { endpoint: FCM, p256dh: 'k', auth: 'a' }), { message: 'SUBSCRIPTION_REQUIRED' })
})
