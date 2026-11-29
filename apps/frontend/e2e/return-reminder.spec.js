import { expect, test } from '@playwright/test'
import { signInWithFakeSession } from './session.js'

const PROFILE = { name: 'Barbearia do Zé', barberName: 'José', slug: 'barbearia-do-ze', phone: '(84) 99999-0000', sellsProducts: false }
const ANA = {
    id: '22222222-2222-4222-8222-222222222222', name: 'Ana Souza', phone: '(84) 99999-1234',
    created_at: '2026-01-01T12:00:00Z', updated_at: '2026-01-01T12:00:00Z',
    returnStatus: 'due', daysSinceVisit: 42, lastVisitAt: '2026-10-18T13:00:00Z', lastVisitService: 'Corte Tradicional',
    nextAppointmentAt: null, lastReminderAt: null, returnIntervalDays: 30, remindersOptOut: false,
    whatsappNumber: '5584999991234', phoneKind: 'mobile'
}
const BRUNO = { ...ANA, id: '33333333-3333-4333-8333-333333333333', name: 'Bruno Lima', returnStatus: 'on_time', daysSinceVisit: 5 }

async function mockCustomersApi(page) {
    const state = { reminders: [], listCalls: [] }

    await page.route((url) => url.pathname === '/api/customers', (route) => {
        const params = new URL(route.request().url()).searchParams
        state.listCalls.push(Object.fromEntries(params))
        const notified = state.reminders.length > 0
        const ana = notified ? { ...ANA, returnStatus: 'notified', lastReminderAt: new Date().toISOString() } : ANA
        const customers = params.get('returnStatus') === 'due' ? (notified ? [] : [ana]) : [ana, BRUNO]
        return route.fulfill({ json: { customers, dueCount: notified ? 0 : 1 } })
    })
    await page.route(`**/api/customers/${ANA.id}`, (route) => {
        const { id, name, phone, created_at, updated_at, ...returnInfo } = ANA
        const notified = state.reminders.length > 0
        return route.fulfill({
            json: {
                customer: { id, name, phone, created_at, updated_at },
                appointments: [],
                returnInfo: notified ? { ...returnInfo, returnStatus: 'notified', lastReminderAt: new Date().toISOString() } : returnInfo
            }
        })
    })
    await page.route(`**/api/customers/${ANA.id}/reminders`, (route) => {
        state.reminders.push(route.request().postDataJSON())
        return route.fulfill({ status: 201, json: { reminder: { id: 'r1' } } })
    })
    await page.route('**/api/profile/return-reminder', (route) => route.fulfill({
        json: {
            settings: {
                returnIntervalDays: 30,
                reminderTemplate: null,
                defaultTemplate: 'Oi, {nome}! Aqui é {negocio}. Já faz {dias} dias. Agende: {link}'
            }
        }
    }))
    // Never leave the test sandbox for the real WhatsApp.
    await page.route('https://wa.me/**', (route) => route.fulfill({ body: 'WhatsApp (simulado)' }))
    return state
}

test('dono chama de volta um cliente sumido e o aviso fica registrado', async ({ page }) => {
    await signInWithFakeSession(page, PROFILE)
    const state = await mockCustomersApi(page)

    await page.goto('/dashboard/customers')
    await page.getByRole('button', { name: 'Para chamar (1)' }).click()
    await expect(page.getByText('Há 42 dias')).toBeVisible()
    expect(state.listCalls.at(-1)).toMatchObject({ returnStatus: 'due' })

    await page.getByRole('button', { name: /Ana Souza/ }).click()
    await expect(page.getByText('Último atendimento há 42 dias · Corte Tradicional')).toBeVisible()
    await page.getByRole('button', { name: 'Chamar para agendar' }).click()

    const dialog = page.getByRole('dialog', { name: 'Chamar Ana Souza para agendar' })
    await expect(dialog.getByLabel('Mensagem')).toHaveValue(/^Oi, Ana! Aqui é Barbearia do Zé\. Já faz 42 dias\./)
    const whatsapp = dialog.getByRole('link', { name: 'Abrir WhatsApp' })
    await expect(whatsapp).toHaveAttribute('href', /^https:\/\/wa\.me\/5584999991234\?text=Oi%2C%20Ana!/)

    const popupPromise = page.waitForEvent('popup')
    await whatsapp.click()
    await (await popupPromise).close()

    await expect(dialog.getByText('Você enviou a mensagem?')).toBeVisible()
    await dialog.getByRole('button', { name: 'Sim, enviei' }).click()

    await expect(page.getByRole('status').filter({ hasText: 'Aviso registrado' })).toBeVisible()
    expect(state.reminders).toHaveLength(1)
    expect(state.reminders[0].message).toContain('/book/barbearia-do-ze')
    await expect(page.getByRole('button', { name: 'Para chamar (0)' })).toBeVisible()
})

test('fila vazia e sem rolagem lateral no celular', async ({ page }) => {
    await signInWithFakeSession(page, PROFILE)
    await page.route((url) => url.pathname === '/api/customers', (route) => route.fulfill({ json: { customers: [], dueCount: 0 } }))

    await page.goto('/dashboard/customers')
    await page.getByRole('button', { name: 'Para chamar (0)' }).click()

    await expect(page.getByText('Ninguém para chamar agora')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    expect(overflow).toBe(false)
})
