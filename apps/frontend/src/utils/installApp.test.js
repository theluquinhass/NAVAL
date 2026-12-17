// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1'
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36'

let app
let controller

function useDevice(userAgent, { standalone = false, path = '/dashboard' } = {}) {
    vi.stubGlobal('navigator', { userAgent, platform: '', maxTouchPoints: 5, standalone })
    window.history.replaceState(null, '', path)
}

function start() {
    const add = window.addEventListener.bind(window)
    const spy = vi.spyOn(window, 'addEventListener').mockImplementation((type, listener) => add(type, listener, { signal: controller.signal }))
    app.startInstallCapture()
    spy.mockRestore()
}

function offerInstall(outcome = 'accepted') {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(async () => {}), userChoice: Promise.resolve({ outcome }) })
    window.dispatchEvent(event)
    return event
}

beforeEach(async () => {
    vi.resetModules()
    controller = new AbortController()
    window.localStorage.clear()
    document.head.innerHTML = '<link rel="manifest" href="/manifest.webmanifest"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="NAVAL">'
    app = await import('./installApp.js')
})
afterEach(() => {
    controller.abort()
    vi.unstubAllGlobals()
})

describe('instalação do app', () => {
    it('escolhe o jeito de instalar de cada aparelho', () => {
        useDevice(IPHONE)
        expect(app.installMode()).toBe('ios')
        useDevice(`${IPHONE} Instagram 400.0`)
        expect(app.installMode()).toBe('in-app')
        useDevice(ANDROID)
        expect(app.installMode()).toBe('android')
        useDevice(DESKTOP)
        expect(app.installMode()).toBeNull()
        useDevice(IPHONE, { standalone: true })
        expect(app.installMode()).toBe('installed')
    })

    it('Android: usa a instalação do Chrome e não convida de novo depois de instalar', async () => {
        useDevice(ANDROID)
        start()
        const event = offerInstall()
        expect(event.defaultPrevented).toBe(true)
        expect(app.installMode()).toBe('prompt')

        expect(await app.promptInstall()).toBe(true)
        expect(event.prompt).toHaveBeenCalledTimes(1)
        expect(app.installMode()).toBe('installed')

        // Uninstalled later: Chrome offers it again.
        offerInstall()
        expect(app.installMode()).toBe('prompt')
    })

    it('Android: recusar na janela do Chrome deixa o passo a passo disponível', async () => {
        useDevice(ANDROID)
        start()
        offerInstall('dismissed')
        expect(await app.promptInstall()).toBe(false)
        expect(app.installMode()).toBe('android')
    })

    it('computador fica com o botão do próprio navegador', () => {
        useDevice(DESKTOP)
        start()
        expect(offerInstall().defaultPrevented).toBe(false)
        expect(app.installMode()).toBeNull()
    })

    it('página de agendamento não oferece o app do dono ao cliente', () => {
        useDevice(ANDROID, { path: '/book/barbearia-do-ze' })
        start()
        expect(offerInstall().defaultPrevented).toBe(true)
        expect(app.installMode()).not.toBe('prompt')
        expect(document.querySelector('link[rel="manifest"], meta[name^="apple-mobile-web-app-"]')).toBeNull()
    })

    it('o painel mantém o manifest', () => {
        useDevice(ANDROID)
        start()
        expect(document.querySelector('link[rel="manifest"]')).not.toBeNull()
    })

    it('"Agora não" vale por 30 dias', () => {
        const now = Date.parse('2026-12-17T12:00:00.000Z')
        expect(app.wasInstallDismissed(now)).toBe(false)
        app.dismissInstall(now)
        expect(app.wasInstallDismissed(now + app.DISMISS_MS - 1)).toBe(true)
        expect(app.wasInstallDismissed(now + app.DISMISS_MS)).toBe(false)
    })
})
