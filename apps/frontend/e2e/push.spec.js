import { expect, test } from '@playwright/test'
import { signInWithFakeSession } from './session.js'

const PROFILE = { name: 'Barbearia do Zé', barberName: 'José', slug: 'barbearia-do-ze', phone: '(84) 99999-0000', sellsProducts: false }
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/e2e-device'

// The real push service (Google) is not reachable in tests: the browser's
// PushManager is replaced by a fake that hands back a subscription.
async function fakeBrowserPush(page) {
    await page.addInitScript((endpoint) => {
        let current = null
        const subscription = {
            endpoint,
            toJSON: () => ({ endpoint, keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } }),
            unsubscribe: async () => { current = null; return true }
        }
        const pushManager = {
            getSubscription: async () => current,
            subscribe: async () => { current = subscription; return subscription }
        }
        const registration = { pushManager }
        Object.defineProperty(navigator, 'serviceWorker', {
            configurable: true,
            value: { register: async () => registration, ready: Promise.resolve(registration), getRegistration: async () => registration }
        })
        window.PushManager = function PushManager() {}
        window.Notification = { permission: 'default', requestPermission: async () => { window.Notification.permission = 'granted'; return 'granted' } }
    }, ENDPOINT)
}

test('barbeiro ativa a notificação no celular, envia um teste e desativa', async ({ page }) => {
    const saved = []
    const tests = []
    const removed = []
    await signInWithFakeSession(page, PROFILE)
    await fakeBrowserPush(page)
    await page.route('**/api/dashboard**', (route) => route.fulfill({ json: { appointments: [], finance: null } }))
    await page.route('**/api/notifications/bookings**', (route) => route.fulfill({ json: { bookings: [], now: new Date().toISOString() } }))
    await page.route('**/api/profile/notifications', (route) => route.fulfill({ json: { settings: { email: true, sound: true } } }))
    await page.route('**/api/notifications/push/public-key', (route) => route.fulfill({ json: { publicKey: 'AQID' } }))
    await page.route('**/api/notifications/push/subscriptions', (route) => {
        const body = route.request().postDataJSON()
        if (route.request().method() === 'DELETE') removed.push(body)
        else saved.push(body)
        return route.fulfill({ status: 204, body: '' })
    })
    await page.route('**/api/notifications/push/test', (route) => {
        tests.push(route.request().postDataJSON())
        return route.fulfill({ status: 204, body: '' })
    })

    await page.goto('/dashboard')
    await page.getByRole('link', { name: 'Ativar notificações' }).click()
    await expect(page).toHaveURL(/\/dashboard\/settings\?tab=notifications$/)

    await page.getByRole('button', { name: 'Ativar notificações neste celular' }).click()
    await expect(page.getByText(/Notificações ativadas neste aparelho/)).toBeVisible()
    expect(saved).toEqual([{ endpoint: ENDPOINT, keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } }])

    await page.getByRole('button', { name: 'Enviar notificação de teste' }).click()
    await expect(page.getByText(/Notificação de teste enviada/)).toBeVisible()
    expect(tests).toEqual([{ endpoint: ENDPOINT }])

    await page.getByRole('button', { name: 'Desativar neste aparelho' }).click()
    await expect(page.getByRole('button', { name: 'Ativar notificações neste celular' })).toBeVisible()
    expect(removed).toEqual([{ endpoint: ENDPOINT }])
})

test('o service worker e o manifest do app são servidos', async ({ request }) => {
    const worker = await request.get('/sw.js')
    expect(worker.ok()).toBe(true)
    expect(await worker.text()).toContain("addEventListener('push'")
    const manifest = await request.get('/manifest.webmanifest')
    expect(manifest.ok()).toBe(true)
    expect((await manifest.json()).display).toBe('standalone')
})
