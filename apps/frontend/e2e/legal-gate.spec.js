import { expect, test } from '@playwright/test'
import { signInWithFakeSession } from './session.js'

const PROFILE = { name: 'Barbearia do Zé', barberName: 'José', slug: 'barbearia-do-ze', phone: '(84) 99999-0000', sellsProducts: false }

test('dono baixa os dados e exclui a conta sem aceitar os termos', async ({ page }) => {
    let deletion = null
    await signInWithFakeSession(page, PROFILE)
    await page.route('**/api/legal/acceptances', (route) => route.fulfill({
        json: { required: { terms: '2026-12-15', privacy: '2026-12-20' }, pending: ['terms', 'privacy'] }
    }))
    await page.route('**/api/account/export', (route) => route.fulfill({ json: { export: { customers: [], appointments: [] } } }))
    await page.route('**/api/account', (route) => {
        deletion = { method: route.request().method(), body: route.request().postDataJSON() }
        return route.fulfill({ status: 204 })
    })

    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { name: 'Antes de continuar' })).toBeVisible()
    await page.getByText('Baixar seus dados ou excluir a conta').click()

    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Agendamentos (planilha)' }).click()
    expect((await download).suggestedFilename()).toMatch(/^naval-agendamentos-.*\.csv$/)

    // The panel must fit the narrow card.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)

    await page.getByLabel('Digite EXCLUIR para confirmar').fill('EXCLUIR')
    await page.getByRole('button', { name: 'Excluir conta e dados' }).click()

    await expect(page.getByRole('heading', { name: 'Antes de continuar' })).toBeHidden()
    await expect(page).toHaveURL(/\/(login)?$/)
    expect(deletion).toEqual({ method: 'DELETE', body: { confirmation: 'EXCLUIR' } })
})
