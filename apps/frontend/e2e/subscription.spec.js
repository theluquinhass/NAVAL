import { expect, test } from '@playwright/test'
import { signInWithFakeSession } from './session.js'

const PROFILE = { name: 'Barbearia do Zé', barberName: 'José', slug: 'barbearia-do-ze', phone: '(84) 99999-0000', sellsProducts: false }

// Relative to today in Fortaleza: a fixed date would turn into an overdue charge.
function fortalezaDatePlus(days) {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date())
    return new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

function toBrDate(isoDate) {
    return isoDate.split('-').reverse().join('/')
}

const NEXT_CHARGE = fortalezaDatePlus(20)
const LAST_ACCESS_DAY = fortalezaDatePlus(19)
const ACTIVE = { status: 'active', hasAccess: true, billingType: 'CREDIT_CARD', currentPeriodEnd: NEXT_CHARGE, graceEndsOn: fortalezaDatePlus(27), canceledAt: null, price: '35.00', invoiceUrl: null }

test('barbeiro sem assinatura vai para a assinatura, paga e o painel é liberado', async ({ page }) => {
    let paid = false
    const checkouts = []
    await signInWithFakeSession(page, PROFILE, { status: 'pending', hasAccess: false })
    await page.route('**/api/profile', (route) => route.fulfill({
        json: { profile: PROFILE, billing: paid ? { status: 'active', hasAccess: true } : { status: 'pending', hasAccess: false } }
    }))
    await page.route('**/api/billing', (route) => route.fulfill({
        json: { billing: paid ? ACTIVE : { ...ACTIVE, status: 'pending', hasAccess: false, invoiceUrl: null } }
    }))
    await page.route('**/api/billing/checkout', (route) => {
        checkouts.push(route.request().postDataJSON())
        return route.fulfill({ status: 201, json: { checkoutUrl: 'https://sandbox.asaas.com/i/pay_1' } })
    })
    await page.route('**/api/dashboard**', (route) => route.fulfill({ json: { appointments: [], finance: null } }))

    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/assinatura$/)
    await expect(page.getByRole('heading', { name: 'Assine o NAVAL para começar' })).toBeVisible()

    await page.getByLabel('CPF ou CNPJ do responsável').fill('52998224725')
    await expect(page.getByLabel('CPF ou CNPJ do responsável')).toHaveValue('529.982.247-25')
    await expect(page.getByRole('radio', { name: /Semestral/ })).toBeChecked()
    await page.getByRole('radio', { name: /Anual/ }).check()
    await page.getByRole('button', { name: 'Assinar por R$ 315,00' }).click()

    await expect(page.getByRole('link', { name: 'Abrir pagamento' })).toHaveAttribute('href', 'https://sandbox.asaas.com/i/pay_1')
    expect(checkouts).toEqual([{ cpfCnpj: '52998224725', billingType: 'CREDIT_CARD', plan: 'yearly' }])

    paid = true
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15_000 })
})

test('barbearia recém-cadastrada entra no painel em teste grátis e vê os dias restantes', async ({ page }) => {
    const lastDay = fortalezaDatePlus(30)
    const trial = { status: 'trial', hasAccess: true, currentPeriodEnd: lastDay }
    await signInWithFakeSession(page, PROFILE, trial)
    await page.route('**/api/dashboard**', (route) => route.fulfill({ json: { appointments: [], finance: null } }))

    await page.goto('/dashboard')

    await expect(page).toHaveURL(/\/dashboard$/)
    const banner = page.getByRole('status').filter({ hasText: 'Teste grátis' })
    await expect(banner).toContainText(`Teste grátis: faltam 30 dias (até ${toBrDate(lastDay)}).`)
    await expect(banner.getByRole('link', { name: 'Assinar agora' })).toHaveAttribute('href', '/dashboard/settings?tab=billing')
})

test('dono cancela o plano nas configurações', async ({ page }) => {
    let canceled = false
    await signInWithFakeSession(page, PROFILE)
    await page.route('**/api/billing', (route) => route.fulfill({
        json: { billing: canceled ? { ...ACTIVE, status: 'canceled', graceEndsOn: null } : ACTIVE }
    }))
    await page.route('**/api/billing/cancel', (route) => {
        canceled = true
        return route.fulfill({ json: { billing: { ...ACTIVE, status: 'canceled', graceEndsOn: null } } })
    })

    await page.goto('/dashboard/settings?tab=billing')
    await expect(page.getByText(`Próxima cobrança em ${toBrDate(NEXT_CHARGE)}.`)).toBeVisible()
    await page.getByRole('button', { name: 'Cancelar plano' }).click()

    const dialog = page.getByRole('dialog', { name: 'Cancelar plano?' })
    // Canceled: the last day with access is the day before the next charge.
    await expect(dialog).toContainText(`continuam funcionando até ${toBrDate(LAST_ACCESS_DAY)}`)
    await dialog.getByRole('button', { name: 'Cancelar plano' }).click()

    await expect(page.getByText(`Você não será mais cobrado. Seu último dia de acesso é ${toBrDate(LAST_ACCESS_DAY)}.`)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Reativar assinatura' })).toBeVisible()
    expect(canceled).toBe(true)
})

test('cliente de barbearia bloqueada vê aviso e não consegue agendar', async ({ page }) => {
    await page.route('**/api/booking/*/availability**', (route) => route.fulfill({
        json: { barbershop: { name: 'Barbearia do Zé', slug: 'barbearia-do-ze' }, bookingEnabled: false, services: [], slots: [] }
    }))

    await page.goto('/book/barbearia-do-ze')

    await expect(page.getByRole('heading', { name: 'Agendamento online indisponível' })).toBeVisible()
    await expect(page.getByText('Barbearia do Zé não está recebendo agendamentos pelo site no momento.', { exact: false })).toBeVisible()
    await expect(page.getByRole('radio')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Confirmar/ })).toHaveCount(0)
})
