import { expect, test } from '@playwright/test'
import { signInWithFakeSession } from './session.js'

const PROFILE = { name: 'Barbearia do Zé', barberName: 'José', slug: 'barbearia-do-ze', phone: '(84) 99999-0000', sellsProducts: false }

function fortalezaToday() {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Fortaleza' }).format(new Date())
}

test('dono bloqueia o almoço em Bloqueios e vê o bloqueio na agenda, no dia e na semana', async ({ page }) => {
    const created = []
    await signInWithFakeSession(page, PROFILE)
    await page.route('**/api/appointments**', (route) => route.fulfill({ json: { appointments: [] } }))
    await page.route('**/api/notifications/**', (route) => route.fulfill({ json: { bookings: [] } }))
    await page.route('**/api/schedule-blocks**', (route) => {
        if (route.request().method() === 'POST') {
            const body = route.request().postDataJSON()
            const block = { id: '44444444-4444-4444-8444-444444444444', starts_at: new Date(body.startsAt).toISOString(), ends_at: new Date(body.endsAt).toISOString(), reason: body.reason }
            created.push(body)
            return route.fulfill({ status: 201, json: { block } })
        }
        const blocks = created.map((body) => ({ id: '44444444-4444-4444-8444-444444444444', starts_at: new Date(body.startsAt).toISOString(), ends_at: new Date(body.endsAt).toISOString(), reason: body.reason }))
        return route.fulfill({ json: { blocks } })
    })

    await page.goto('/dashboard/agenda')
    await expect(page.getByRole('button', { name: 'Novo agendamento' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Bloquear horário' })).toHaveCount(0)

    await page.goto('/dashboard/schedule-blocks')
    await page.getByRole('button', { name: 'Bloquear horário' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Bloquear horário' })
    await dialog.getByLabel('De').fill('12:00')
    await dialog.getByLabel('Até').fill('13:00')
    await dialog.getByLabel('Motivo (opcional)').fill('Almoço')
    await dialog.getByRole('button', { name: 'Bloquear' }).click()

    await expect(dialog).toBeHidden()
    const today = fortalezaToday()
    expect(created).toEqual([{ startsAt: `${today}T12:00:00-03:00`, endsAt: `${today}T13:00:00-03:00`, reason: 'Almoço' }])

    await page.goto('/dashboard/agenda')
    const block = page.getByRole('list', { name: 'Horários bloqueados' }).getByRole('listitem')
    await expect(block).toContainText('Bloqueado')
    await expect(block).toContainText('12:00 – 13:00')
    await expect(block).toContainText('Almoço')

    await page.getByRole('button', { name: 'Semana' }).click()
    await expect(page.getByText('Bloqueado 12:00')).toBeVisible()
})

test('dono abre Bloqueios pelo menu, bloqueia uma folga e remove', async ({ page }, testInfo) => {
    let blocks = []
    await signInWithFakeSession(page, PROFILE)
    await page.route('**/api/appointments**', (route) => route.fulfill({ json: { appointments: [] } }))
    await page.route('**/api/notifications/**', (route) => route.fulfill({ json: { bookings: [] } }))
    await page.route('**/api/schedule-blocks**', (route) => {
        const method = route.request().method()
        if (method === 'POST') {
            const body = route.request().postDataJSON()
            const block = { id: '55555555-5555-4555-8555-555555555555', starts_at: new Date(body.startsAt).toISOString(), ends_at: new Date(body.endsAt).toISOString(), reason: body.reason }
            blocks = [...blocks, block]
            return route.fulfill({ status: 201, json: { block } })
        }
        if (method === 'DELETE') {
            blocks = []
            return route.fulfill({ status: 204 })
        }
        return route.fulfill({ json: { blocks } })
    })

    await page.goto('/dashboard')
    if (testInfo.project.name === 'mobile') await page.getByRole('button', { name: 'Abrir menu de navegação' }).click()
    await page.getByRole('link', { name: 'Bloqueios' }).click()
    await expect(page).toHaveURL(/\/dashboard\/schedule-blocks$/)
    await expect(page.getByRole('heading', { name: 'Bloqueios de horário' })).toBeVisible()
    await expect(page.getByText('Nenhum horário bloqueado')).toBeVisible()

    await page.getByRole('button', { name: 'Bloquear horário' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Bloquear horário' })
    await dialog.getByRole('radio', { name: 'Dia inteiro' }).check()
    await dialog.getByLabel('Motivo (opcional)').fill('Folga')
    await dialog.getByRole('button', { name: 'Bloquear' }).click()

    await expect(dialog).toBeHidden()
    const item = page.getByRole('listitem').filter({ hasText: 'Folga' })
    await expect(item).toContainText('Dia inteiro')

    await item.getByRole('button', { name: /Remover bloqueio/ }).click()
    await page.getByRole('button', { name: 'Remover bloqueio', exact: true }).click()
    await expect(page.getByText('Nenhum horário bloqueado')).toBeVisible()
})

test('dono bloqueia as férias com primeiro e último dia pelo calendário', async ({ page }) => {
    const created = []
    await signInWithFakeSession(page, PROFILE)
    await page.route('**/api/notifications/**', (route) => route.fulfill({ json: { bookings: [] } }))
    await page.route('**/api/schedule-blocks**', (route) => {
        if (route.request().method() === 'POST') {
            const body = route.request().postDataJSON()
            created.push(body)
            return route.fulfill({ status: 201, json: { block: { id: '66666666-6666-4666-8666-666666666666', starts_at: new Date(body.startsAt).toISOString(), ends_at: new Date(body.endsAt).toISOString(), reason: body.reason } } })
        }
        const blocks = created.map((body) => ({ id: '66666666-6666-4666-8666-666666666666', starts_at: new Date(body.startsAt).toISOString(), ends_at: new Date(body.endsAt).toISOString(), reason: body.reason }))
        return route.fulfill({ json: { blocks } })
    })

    const today = fortalezaToday()
    const last = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Fortaleza' }).format(new Date(Date.parse(`${today}T12:00:00-03:00`) + 10 * 864e5))
    const nextDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Fortaleza' }).format(new Date(Date.parse(`${last}T12:00:00-03:00`) + 864e5))

    await page.goto('/dashboard/schedule-blocks')
    await page.getByRole('button', { name: 'Bloquear horário' }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Bloquear horário' })
    await dialog.getByRole('radio', { name: 'Vários dias' }).check()
    await dialog.locator('#block-last-date').click()
    if (last.slice(0, 7) !== today.slice(0, 7)) await dialog.getByRole('button', { name: 'Próximo mês' }).click()
    await dialog.getByRole('button', { name: new RegExp(`^${Number(last.slice(8))} de `) }).click()
    await dialog.getByLabel('Motivo (opcional)').fill('Férias')
    await dialog.getByRole('button', { name: 'Bloquear' }).click()

    await expect(dialog).toBeHidden()
    expect(created).toEqual([{ startsAt: `${today}T00:00:00-03:00`, endsAt: `${nextDay}T00:00:00-03:00`, reason: 'Férias' }])
    const item = page.getByRole('listitem').filter({ hasText: 'Férias' })
    await expect(item).toContainText(`Dia inteiro até ${last.slice(8)}/${last.slice(5, 7)}`)
})
