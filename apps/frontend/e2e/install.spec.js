import { devices, expect, test } from '@playwright/test'
import { signInWithFakeSession } from './session.js'

const PROFILE = { name: 'Barbearia do Zé', barberName: 'José', slug: 'barbearia-do-ze', phone: '(84) 99999-0000', sellsProducts: false }

async function openDashboard(browser, userAgent, beforeOpen) {
    const context = await browser.newContext({ userAgent, viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true })
    const page = await context.newPage()
    await signInWithFakeSession(page, PROFILE)
    await page.route('**/api/dashboard**', (route) => route.fulfill({ json: { appointments: [], finance: null } }))
    await page.route('**/api/notifications/bookings**', (route) => route.fulfill({ json: { bookings: [], now: new Date().toISOString() } }))
    await beforeOpen?.(page)
    await page.goto('/dashboard')
    return { context, page }
}

test('iPhone: convite, passo a passo e "Agora não"; o menu continua oferecendo', async ({ browser }) => {
    const { context, page } = await openDashboard(browser, devices['iPhone 15'].userAgent)
    await page.getByRole('button', { name: 'Instalar app' }).click()
    const dialog = page.getByRole('dialog', { name: 'Instalar o NAVAL no celular' })
    await expect(dialog).toContainText('Adicionar à Tela de Início')
    await dialog.getByRole('button', { name: 'Entendi' }).click()
    await page.getByRole('button', { name: 'Agora não' }).click()
    await page.reload()
    await page.getByRole('button', { name: 'Abrir menu de navegação' }).click()
    await expect(page.getByRole('button', { name: 'Instalar app', exact: true })).toBeHidden()
    await page.getByRole('button', { name: 'Instalar o app' }).click()
    await expect(dialog).toBeVisible()
    await context.close()
})

test('Android: "Instalar app" abre a instalação do navegador', async ({ browser }) => {
    const { context, page } = await openDashboard(browser, devices['Pixel 7'].userAgent)
    await expect(page.getByRole('button', { name: 'Instalar app' })).toBeVisible()
    await page.evaluate(() => {
        const event = new Event('beforeinstallprompt', { cancelable: true })
        event.prompt = async () => { window.installPrompted = true }
        event.userChoice = Promise.resolve({ outcome: 'accepted' })
        window.dispatchEvent(event)
    })
    await page.getByRole('button', { name: 'Instalar app' }).click()
    await expect(page.getByText(/NAVAL instalado/)).toBeVisible()
    expect(await page.evaluate(() => window.installPrompted)).toBe(true)
    await context.close()
})
