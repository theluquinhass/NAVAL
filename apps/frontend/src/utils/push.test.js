import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../services/notificationApi.js', () => ({
    getPushPublicKey: vi.fn(),
    savePushSubscription: vi.fn(),
    deletePushSubscription: vi.fn()
}))

const api = await import('../services/notificationApi.js')
const { disablePush, disablePushOnLogout, enablePush, pushSupport, syncPushSubscription, urlBase64ToUint8Array } = await import('./push.js')

const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile'
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Safari/604.1'

function fakeWindow({ userAgent = ANDROID_UA, standalone = false, capable = true, permission = 'default', subscription = null } = {}) {
    const pushManager = {
        getSubscription: vi.fn(async () => subscription),
        subscribe: vi.fn(async (options) => ({
            endpoint: 'https://fcm.googleapis.com/fcm/send/novo',
            options,
            toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/novo', keys: { p256dh: 'k', auth: 'a' } })
        }))
    }
    const registration = { pushManager }
    const win = {
        navigator: { userAgent, platform: 'Linux', maxTouchPoints: 5, standalone },
        matchMedia: () => ({ matches: standalone })
    }
    if (capable) {
        win.navigator.serviceWorker = { register: vi.fn(async () => registration), ready: Promise.resolve(registration), getRegistration: vi.fn(async () => registration) }
        win.PushManager = function PushManager() {}
        win.Notification = { permission, requestPermission: vi.fn(async () => permission === 'default' ? 'granted' : permission) }
    }
    return { win, pushManager }
}

afterEach(() => vi.clearAllMocks())

describe('suporte a notificação no celular', () => {
    it('Android com Chrome está pronto; navegador sem push não', () => {
        expect(pushSupport(fakeWindow().win)).toBe('ready')
        expect(pushSupport(fakeWindow({ capable: false }).win)).toBe('unsupported')
    })

    it('iPhone só funciona instalado na Tela de Início', () => {
        expect(pushSupport(fakeWindow({ userAgent: IPHONE_UA, capable: false }).win)).toBe('ios-install')
        expect(pushSupport(fakeWindow({ userAgent: IPHONE_UA, standalone: true }).win)).toBe('ready')
    })

    it('converte a chave pública base64url para bytes', () => {
        expect(Array.from(urlBase64ToUint8Array('AQID_-8'))).toEqual([1, 2, 3, 255, 239])
    })
})

describe('ativar e desativar', () => {
    it('pede permissão, inscreve com a chave do servidor e salva o aparelho', async () => {
        api.getPushPublicKey.mockResolvedValue('AQID')
        const { win, pushManager } = fakeWindow()

        await enablePush(win)

        expect(win.navigator.serviceWorker.register).toHaveBeenCalledWith('/sw.js', { scope: '/' })
        expect(pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: new Uint8Array([1, 2, 3]) })
        expect(api.savePushSubscription).toHaveBeenCalledWith({ endpoint: 'https://fcm.googleapis.com/fcm/send/novo', keys: { p256dh: 'k', auth: 'a' } })
    })

    it('permissão negada não inscreve nada', async () => {
        const { win, pushManager } = fakeWindow({ permission: 'denied' })
        await expect(enablePush(win)).rejects.toThrow('PUSH_DENIED')
        expect(pushManager.subscribe).not.toHaveBeenCalled()
        expect(api.savePushSubscription).not.toHaveBeenCalled()
    })

    it('servidor sem push configurado avisa antes de inscrever', async () => {
        api.getPushPublicKey.mockResolvedValue(null)
        const { win, pushManager } = fakeWindow()
        await expect(enablePush(win)).rejects.toThrow('PUSH_NOT_CONFIGURED')
        expect(pushManager.subscribe).not.toHaveBeenCalled()
    })

    it('desativar remove no servidor e no navegador', async () => {
        const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/atual', unsubscribe: vi.fn(async () => true) }
        const { win } = fakeWindow({ subscription })

        await disablePush(win)

        expect(api.deletePushSubscription).toHaveBeenCalledWith('https://fcm.googleapis.com/fcm/send/atual')
        expect(subscription.unsubscribe).toHaveBeenCalled()
    })
})

describe('servidor e navegador sempre juntos', () => {
    it('inscrição feita com outra chave do servidor é refeita', async () => {
        api.getPushPublicKey.mockResolvedValue('AQID')
        const old = { endpoint: 'https://fcm.googleapis.com/fcm/send/velho', options: { applicationServerKey: new Uint8Array([9, 9, 9]).buffer }, unsubscribe: vi.fn(async () => true) }
        const { win, pushManager } = fakeWindow({ subscription: old })

        await enablePush(win)

        expect(old.unsubscribe).toHaveBeenCalled()
        expect(pushManager.subscribe).toHaveBeenCalled()
    })

    it('se o servidor não salvar, desfaz a inscrição no navegador', async () => {
        api.getPushPublicKey.mockResolvedValue('AQID')
        api.savePushSubscription.mockRejectedValueOnce(new Error('500'))
        const { win, pushManager } = fakeWindow()
        const unsubscribe = vi.fn(async () => true)
        pushManager.subscribe.mockResolvedValueOnce({ endpoint: 'https://fcm.googleapis.com/fcm/send/n', toJSON: () => ({}), unsubscribe })

        await expect(enablePush(win)).rejects.toThrow('500')
        expect(unsubscribe).toHaveBeenCalled()
    })

    it('sincroniza: salva de novo a inscrição que o navegador já tem', async () => {
        const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/atual', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/atual' }) }
        const { win } = fakeWindow({ subscription })
        expect(await syncPushSubscription(win)).toBe(subscription)
        expect(api.savePushSubscription).toHaveBeenCalledWith({ endpoint: 'https://fcm.googleapis.com/fcm/send/atual' })
    })

    it('ao sair da conta, desliga no navegador mesmo se o servidor falhar', async () => {
        api.deletePushSubscription.mockRejectedValueOnce(new Error('401'))
        const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/atual', unsubscribe: vi.fn(async () => true) }
        const { win } = fakeWindow({ subscription })

        await disablePushOnLogout(win)

        expect(subscription.unsubscribe).toHaveBeenCalled()
    })
})
