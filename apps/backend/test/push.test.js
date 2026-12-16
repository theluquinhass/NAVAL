import { mock, test } from 'node:test'
import assert from 'node:assert/strict'
import { createECDH, randomBytes } from 'node:crypto'
import { EventEmitter } from 'node:events'
import https from 'node:https'
import { getPushConfig, isAllowedPushEndpoint } from '../src/config/push.js'
import { validatePushEndpoint, validatePushSubscription } from '../src/validation/pushValidation.js'
import { sendPush } from '../src/services/pushSender.js'

const P256DH = 'B' + 'A'.repeat(86)
const AUTH = 'A'.repeat(22)
const FCM = 'https://fcm.googleapis.com/fcm/send/abc123'
const CONFIG = { publicKey: 'pub', privateKey: 'priv', subject: 'mailto:suporte@appnaval.com' }

function pair() {
    const ecdh = createECDH('prime256v1')
    ecdh.generateKeys()
    return { publicKey: ecdh.getPublicKey('base64url'), privateKey: ecdh.getPrivateKey('base64url') }
}

test('aceita só endereços dos serviços de push (sem SSRF para endereços internos)', () => {
    for (const ok of [FCM, 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/abc', 'https://wns2-par02p.notify.windows.com/w/?token=x']) {
        assert.equal(isAllowedPushEndpoint(ok), true, ok)
    }
    for (const bad of [
        'http://fcm.googleapis.com/fcm/send/x',
        'https://fcm.googleapis.com:8443/fcm/send/x',
        'https://fcm.googleapis.com.evil.com/x',
        'https://user:pass@fcm.googleapis.com/x',
        'https://169.254.169.254/latest/meta-data',
        'https://localhost/x',
        'https://evilpush.apple.com.attacker.net/x',
        'https://FCM.googleapis.com/fcm/send/x',
        'https://fcm.googleapis.com:443/fcm/send/x',
        'nao é url',
        `https://fcm.googleapis.com/${'a'.repeat(1000)}`,
        null
    ]) {
        assert.equal(isAllowedPushEndpoint(bad), false, String(bad).slice(0, 60))
    }
})

test('configuração VAPID: exige as três variáveis e contato mailto/https', () => {
    assert.deepEqual(getPushConfig({ VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', VAPID_SUBJECT: 'mailto:a@b.com' }),
        { publicKey: 'pub', privateKey: 'priv', subject: 'mailto:a@b.com' })
    assert.equal(getPushConfig({ VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: '', VAPID_SUBJECT: 'mailto:a@b.com' }), null)
    assert.equal(getPushConfig({ VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', VAPID_SUBJECT: 'a@b.com' }), null)
})

test('valida a inscrição enviada pelo navegador', () => {
    assert.deepEqual(validatePushSubscription({ endpoint: FCM, keys: { p256dh: P256DH, auth: AUTH } }),
        { subscription: { endpoint: FCM, p256dh: P256DH, auth: AUTH } })
    for (const body of [
        null, [], {},
        { endpoint: 'https://interno.local/x', keys: { p256dh: P256DH, auth: AUTH } },
        { endpoint: FCM },
        { endpoint: FCM, keys: { p256dh: 'curta', auth: AUTH } },
        { endpoint: FCM, keys: { p256dh: P256DH, auth: 'com espaço e+/' } }
    ]) {
        assert.ok(validatePushSubscription(body).error, JSON.stringify(body))
    }
    assert.deepEqual(validatePushEndpoint({ endpoint: FCM }), { endpoint: FCM })
    assert.ok(validatePushEndpoint({ endpoint: 'https://x.local/' }).error)
})

test('envio: mensagem criptografada com VAPID; 404/410 = aparelho saiu; outros erros sobem', async () => {
    const calls = []
    const ok = { sendNotification: async (...args) => { calls.push(args) } }
    assert.equal(await sendPush(CONFIG, { endpoint: FCM, p256dh: P256DH, auth: AUTH }, { title: 'T', body: 'B', url: '/x' }, ok), 'sent')
    const [subscription, payload, options] = calls[0]
    assert.deepEqual(subscription, { endpoint: FCM, keys: { p256dh: P256DH, auth: AUTH } })
    assert.deepEqual(JSON.parse(payload), { title: 'T', body: 'B', url: '/x' })
    assert.deepEqual(options.vapidDetails, { subject: CONFIG.subject, publicKey: 'pub', privateKey: 'priv' })
    assert.equal(options.urgency, 'high')

    for (const statusCode of [404, 410]) {
        const gone = { sendNotification: async () => { throw Object.assign(new Error('gone'), { statusCode }) } }
        assert.equal(await sendPush(CONFIG, { endpoint: FCM, p256dh: P256DH, auth: AUTH }, {}, gone), 'gone')
    }
    const down = { sendNotification: async () => { throw Object.assign(new Error('down'), { statusCode: 503 }) } }
    await assert.rejects(sendPush(CONFIG, { endpoint: FCM, p256dh: P256DH, auth: AUTH }, {}, down), { message: 'PUSH_SEND_FAILED' })

    // A forbidden endpoint never leaves the server.
    const never = { sendNotification: async () => { throw new Error('não deveria chamar') } }
    assert.equal(await sendPush(CONFIG, { endpoint: 'https://interno.local/x', p256dh: P256DH, auth: AUTH }, {}, never), 'gone')
})

test('sendPush com a biblioteca web-push de verdade monta, cifra e assina a mensagem', async () => {
    const vapid = pair()
    const requests = []
    // Only the network is replaced: the library itself runs for real.
    const request = mock.method(https, 'request', (options, onResponse) => {
        const outgoing = new EventEmitter()
        const chunks = []
        outgoing.setTimeout = () => {}
        outgoing.destroy = () => {}
        outgoing.write = (chunk) => { chunks.push(Buffer.from(chunk)) }
        outgoing.end = () => {
            requests.push({ options, body: Buffer.concat(chunks) })
            const response = Object.assign(new EventEmitter(), { statusCode: 201, headers: {} })
            onResponse(response)
            response.emit('end')
        }
        return outgoing
    })
    try {
        const device = { endpoint: FCM, p256dh: pair().publicKey, auth: randomBytes(16).toString('base64url') }
        const result = await sendPush({ ...vapid, subject: 'mailto:teste@example.com' }, device, { title: 'Novo agendamento', body: 'B', url: '/x' })

        assert.equal(result, 'sent')
        assert.equal(requests.length, 1)
        const { options, body } = requests[0]
        assert.equal(options.method, 'POST')
        assert.equal(options.hostname, new URL(FCM).hostname)
        assert.match(options.headers.Authorization, /^vapid t=.+, k=.+/)
        assert.equal(options.headers['Content-Encoding'], 'aes128gcm')
        assert.equal(Number(options.headers.TTL), 21600)
        assert.equal(options.headers.Urgency, 'high')
        assert.ok(body.length > 0)
        assert.equal(body.includes('Novo agendamento'), false)
    } finally {
        request.mock.restore()
    }
})

test('sendPush desiste quando o serviço de push não responde', async () => {
    const requests = []
    // The service accepts the connection and stays silent until the socket times out.
    const request = mock.method(https, 'request', (options) => {
        const outgoing = new EventEmitter()
        outgoing.write = () => {}
        outgoing.destroy = (error) => { outgoing.emit('error', error) }
        outgoing.end = () => {
            requests.push(options)
            if (!outgoing.emit('timeout')) outgoing.emit('error', new Error('ficaria pendurado'))
        }
        return outgoing
    })
    try {
        const device = { endpoint: FCM, p256dh: pair().publicKey, auth: randomBytes(16).toString('base64url') }
        await assert.rejects(
            sendPush({ ...pair(), subject: 'mailto:teste@example.com' }, device, { title: 'T', body: 'B', url: '/x' }),
            { message: 'PUSH_SEND_FAILED', cause: { status: null, message: 'Socket timeout' } }
        )
        assert.equal(requests[0].timeout, 10_000)
    } finally {
        request.mock.restore()
    }
})
