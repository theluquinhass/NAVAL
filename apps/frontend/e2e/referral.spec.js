import { expect, test } from '@playwright/test'
import { signInWithFakeSession } from './session.js'

const LINK = { id: 'link-1', code: 'joao-7k2m', name: 'João da distribuidora', active: true, signups: 5, trial: 1, paying: 2, canceled: 1, other: 1, paid_total: '245.00' }

test('quem abre o link de indicação leva o código até o cadastro, sem guardar nada no navegador', async ({ page }) => {
    let signUp = null
    await page.route('https://example.supabase.co/**', (route) => {
        if (!route.request().url().includes('/signup')) return route.fulfill({ json: {} })
        signUp = route.request().postDataJSON()
        return route.fulfill({ json: { id: 'user-1', email: 'ze@example.com', identities: [{ id: '1' }] } })
    })

    await page.goto('/?ref=joao-7k2m')
    await page.locator('main a[href="/register"]').first().click()
    await expect(page).toHaveURL(/\/register\?ref=joao-7k2m$/)
    await page.reload()

    await page.getByLabel('Nome').fill('Zé')
    await page.getByLabel('E-mail').fill('ze@example.com')
    await page.getByLabel('Senha', { exact: true }).fill('senha-forte-123')
    await page.getByLabel('Confirmar senha').fill('senha-forte-123')
    await page.getByRole('button', { name: 'Criar conta' }).click()

    await expect(page.locator('.auth-feedback')).toContainText('Cadastro realizado')
    expect(signUp.data).toEqual({ name: 'Zé', referral_code: 'joao-7k2m' })
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain('joao')
    expect(await page.context().cookies()).toEqual([])
})

test('admin vê as indicações sem a página passar da largura da tela', async ({ page }, testInfo) => {
    await signInWithFakeSession(page, null, null, { role: 'admin' })
    await page.route('**/api/admin/referrals', (route) => route.fulfill({ json: { links: [LINK] } }))

    await page.goto('/admin/referrals')
    await expect(page.getByRole('link', { name: LINK.name })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Clientes' })).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('indicacoes.png'), fullPage: true })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
