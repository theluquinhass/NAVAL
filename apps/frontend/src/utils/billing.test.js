import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHECKOUT_ERROR_MESSAGES, addDaysTo, billingSummary, freeDaysBlockedReason, freeDaysOutcome, trialDaysLeft, canCancel, documentDigits, formatCpfCnpj, formatDateOnly, formatTimestampDate, isPlausibleDocument, safePaymentUrl, subscriptionOf } from './billing.js'
import { getErrorMessage } from './dashboard.js'

// The summaries compare the billing dates below with today.
beforeEach(() => {
    vi.setSystemTime('2026-12-05T15:00:00.000Z')
})

afterEach(() => {
    vi.useRealTimers()
})

describe('formatDateOnly', () => {
    it('formata datas sem depender do fuso da máquina', () => {
        expect(formatDateOnly('2026-12-29')).toBe('29/12/2026')
        expect(formatDateOnly(null)).toBe('')
    })
})

describe('billingSummary', () => {
    it('ativa mostra a próxima cobrança', () => {
        expect(billingSummary({ status: 'active', hasAccess: true, currentPeriodEnd: '2026-12-29' }))
            .toEqual({ label: 'Ativa', tone: 'success', detail: 'Próxima cobrança em 29/12/2026.' })
    })

    it('em atraso mostra até quando o painel continua liberado', () => {
        expect(billingSummary({ status: 'past_due', hasAccess: true, graceEndsOn: '2026-12-06' }).detail)
            .toBe('Pague até 06/12/2026 para o painel não ser bloqueado.')
    })

    it('cancelada diferencia acesso restante de acesso encerrado', () => {
        expect(billingSummary({ status: 'canceled', hasAccess: true, currentPeriodEnd: '2026-12-29' }).detail)
            .toBe('Você não será mais cobrado. Seu último dia de acesso é 28/12/2026.')
        expect(billingSummary({ status: 'canceled', hasAccess: false, currentPeriodEnd: '2026-11-01' }).detail)
            .toBe('O plano foi cancelado e o acesso terminou.')
    })

    it('cancelada com cartão em confirmação avisa a data da primeira cobrança', () => {
        const summary = billingSummary({ status: 'canceled', hasAccess: true, currentPeriodEnd: '2026-12-29', cardPending: true })
        expect(summary.label).toBe('Cartão em confirmação')
        expect(summary.detail).toBe('Estamos confirmando seu cartão com o Asaas. Nada é cobrado agora: a primeira cobrança será em 29/12/2026.')
        // Paid period over: an abandoned checkout must not promise a past date.
        expect(billingSummary({ status: 'canceled', hasAccess: false, currentPeriodEnd: '2026-11-01', cardPending: true }).detail)
            .toBe('O plano foi cancelado e o acesso terminou.')
    })

    it('pendente e isenta têm textos próprios', () => {
        expect(billingSummary({ status: 'pending', hasAccess: false }).label).toBe('Aguardando pagamento')
        expect(billingSummary({ status: 'exempt', hasAccess: true }).detail).toBe('Sua conta não paga assinatura.')
    })

    it('atraso já fora da tolerância aparece como bloqueada', () => {
        expect(billingSummary({ status: 'past_due', hasAccess: false, graceEndsOn: '2026-11-01' }))
            .toMatchObject({ label: 'Bloqueada', tone: 'danger' })
    })
})

describe('canCancel', () => {
    it('só permite cancelar assinatura ativa ou em atraso', () => {
        expect(canCancel({ status: 'active' })).toBe(true)
        expect(canCancel({ status: 'past_due' })).toBe(true)
        expect(canCancel({ status: 'canceled' })).toBe(false)
        expect(canCancel({ status: 'exempt' })).toBe(false)
        expect(canCancel(null)).toBe(false)
    })
})

describe('CPF/CNPJ', () => {
    it('aplica a máscara de CPF ou CNPJ conforme a quantidade de dígitos', () => {
        expect(formatCpfCnpj('52998224725')).toBe('529.982.247-25')
        expect(formatCpfCnpj('5299822')).toBe('529.982.2')
        expect(formatCpfCnpj('11222333000181')).toBe('11.222.333/0001-81')
        expect(formatCpfCnpj('abc529')).toBe('529')
    })

    it('aceita só 11 ou 14 dígitos (o servidor confere os verificadores)', () => {
        expect(documentDigits('529.982.247-25')).toBe('52998224725')
        expect(isPlausibleDocument('529.982.247-25')).toBe(true)
        expect(isPlausibleDocument('11.222.333/0001-81')).toBe(true)
        expect(isPlausibleDocument('529.982')).toBe(false)
    })
})

describe('formatTimestampDate', () => {
    it('mostra o dia de um timestamp no fuso de Fortaleza', () => {
        expect(formatTimestampDate('2026-11-15T10:00:00Z')).toBe('15/11/2026')
        // 01:30 UTC on the 16th is still the 15th in Fortaleza (UTC-3).
        expect(formatTimestampDate('2026-11-16T01:30:00+00:00')).toBe('15/11/2026')
    })

    it('fica vazio sem valor em vez de mostrar 1969', () => {
        expect(formatTimestampDate(null)).toBe('')
        expect(formatTimestampDate(undefined)).toBe('')
    })
})

describe('safePaymentUrl', () => {
    it('aceita apenas links HTTPS', () => {
        expect(safePaymentUrl('https://www.asaas.com/i/pay_1')).toBe('https://www.asaas.com/i/pay_1')
        expect(safePaymentUrl('http://www.asaas.com/i/pay_1')).toBeNull()
        expect(safePaymentUrl('javascript:alert(1)')).toBeNull()
        expect(safePaymentUrl('data:text/html,<script>alert(1)</script>')).toBeNull()
        expect(safePaymentUrl('/relativo')).toBeNull()
        expect(safePaymentUrl('')).toBeNull()
        expect(safePaymentUrl(null)).toBeNull()
        expect(safePaymentUrl({ href: 'https://x' })).toBeNull()
    })
})

describe('subscriptionOf', () => {
    it('aceita a assinatura embutida como objeto (PK) ou lista', () => {
        expect(subscriptionOf({ billing_subscriptions: { status: 'active' } })).toEqual({ status: 'active' })
        expect(subscriptionOf({ billing_subscriptions: [{ status: 'past_due' }] })).toEqual({ status: 'past_due' })
        expect(subscriptionOf({ billing_subscriptions: [] })).toBeNull()
        expect(subscriptionOf({ billing_subscriptions: null })).toBeNull()
        expect(subscriptionOf(null)).toBeNull()
    })
})

describe('mensagens do checkout', () => {
    it('409 mostra o motivo enviado pelo servidor (assinatura ativa ou cobrança sendo gerada)', () => {
        const inProgress = { response: { status: 409, data: { error: 'Já existe uma cobrança sendo gerada. Aguarde alguns segundos e atualize a página.' } } }
        expect(getErrorMessage(inProgress, 'fallback', CHECKOUT_ERROR_MESSAGES))
            .toBe('Já existe uma cobrança sendo gerada. Aguarde alguns segundos e atualize a página.')
    })
})

describe('teste grátis', () => {
    it('mostra até quando vai o teste e que a cobrança só vem no fim', () => {
        const summary = billingSummary({ status: 'trial', hasAccess: true, currentPeriodEnd: '2027-01-01' })
        expect(summary.label).toBe('Teste grátis')
        expect(summary.detail).toBe('Seu teste grátis vai até 01/01/2027. Assine antes para não perder o acesso: a primeira cobrança fica para esse dia, nunca antes.')
    })

    it('cartão cadastrado durante o teste aparece em confirmação', () => {
        const summary = billingSummary({ status: 'trial', hasAccess: true, currentPeriodEnd: '2027-01-01', cardPending: true })
        expect(summary.label).toBe('Cartão em confirmação')
        expect(summary.detail).toContain('a primeira cobrança será em 01/01/2027')
    })

    it('teste vencido pede para assinar', () => {
        expect(billingSummary({ status: 'trial', hasAccess: false, currentPeriodEnd: '2026-11-01' }))
            .toEqual({ label: 'Teste encerrado', tone: 'danger', detail: 'O teste grátis terminou. Assine para continuar usando o NAVAL.' })
    })

    it('calcula datas e os dias restantes do teste pelo calendário', () => {
        expect(addDaysTo('2026-12-02', 30)).toBe('2027-01-01')
        expect(addDaysTo('2026-12-31', 1)).toBe('2027-01-01')
        expect(trialDaysLeft('2027-01-01', '2026-12-02')).toBe(30)
        expect(trialDaysLeft('2026-12-02', '2026-12-02')).toBe(0)
        expect(trialDaysLeft(null, '2026-12-02')).toBe(null)
    })
})

describe('dias grátis (admin)', () => {
    const TODAY = '2026-12-08'

    it('prevê o mesmo resultado da API para cada situação', () => {
        expect(freeDaysOutcome({ status: 'active', current_period_end: '2027-01-10', asaas_subscription_id: 'sub_1' }, 30, TODAY))
            .toEqual({ kind: 'charge', date: '2027-02-09', dropsCharge: false })
        expect(freeDaysOutcome({ status: 'trial', current_period_end: '2026-12-08' }, 1, TODAY))
            .toEqual({ kind: 'trial', date: '2026-12-09', dropsCharge: false })
        expect(freeDaysOutcome({ status: 'canceled', current_period_end: '2026-12-20' }, 10, TODAY))
            .toEqual({ kind: 'period', date: '2026-12-30', dropsCharge: false })
        expect(freeDaysOutcome({ status: 'pending', current_period_end: null, asaas_subscription_id: 'sub_1' }, 30, TODAY))
            .toEqual({ kind: 'trial', date: '2027-01-06', dropsCharge: true })
    })

    it('explica quando não se aplica', () => {
        expect(freeDaysBlockedReason({ status: 'exempt' })).toMatch(/isenta/)
        expect(freeDaysBlockedReason({ status: 'past_due' })).toMatch(/atraso/)
        expect(freeDaysBlockedReason({ status: 'trial', asaas_checkout_id: 'chk_1', asaas_checkout_created_at: new Date().toISOString() })).toMatch(/cartão/)
        // Abandoned checkout (expired in Asaas) no longer blocks.
        expect(freeDaysBlockedReason({ status: 'trial', asaas_checkout_id: 'chk_1', asaas_checkout_created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString() })).toBe(null)
        expect(freeDaysBlockedReason({ status: 'active' })).toBe(null)
    })
})

describe('planos', () => {
    it('formata preço, preço por mês, economia e o texto dos Termos', async () => {
        const { planPriceLabel, planMonthlyLabel, planSavings, planTermsLabel, planOf, LOWEST_MONTHLY_LABEL } = await import('./billing.js')
        expect(planPriceLabel('monthly')).toBe('R$ 35,00/mês')
        expect(planPriceLabel('semiannual')).toBe('R$ 175,00/semestre')
        expect(planMonthlyLabel('semiannual')).toBe('R$ 29,17/mês')
        expect(planMonthlyLabel('yearly')).toBe('R$ 26,25/mês')
        expect(planSavings('monthly')).toBe(0)
        expect(planSavings('semiannual')).toBe(35)
        expect(planSavings('yearly')).toBe(105)
        expect(planTermsLabel('monthly')).toBe('R$ 35,00 por mês')
        expect(planTermsLabel('semiannual')).toBe('R$ 175,00 a cada 6 meses (R$ 29,17 por mês)')
        expect(planTermsLabel('yearly')).toBe('R$ 315,00 por ano (R$ 26,25 por mês)')
        expect(planOf('weekly').id).toBe('monthly')
        expect(planOf(undefined).id).toBe('monthly')
        expect(LOWEST_MONTHLY_LABEL).toBe('R$ 26,25/mês')
    })
})

describe('mensagens de erro da assinatura', () => {
    it('mostram o texto do servidor (com código) e não uma frase fixa por status', async () => {
        const { billingErrorMessage } = await import('./billing.js')
        const down = { response: { status: 502, data: { code: 'ASAAS_UNAVAILABLE', error: 'O serviço de pagamento não respondeu. Tente novamente em instantes.' } } }
        expect(billingErrorMessage(down, 'x')).toBe('O serviço de pagamento não respondeu. Tente novamente em instantes.')
        expect(billingErrorMessage({ response: { status: 502, data: {} } }, 'Não foi possível concluir o reembolso.')).not.toMatch(/garantida/)
    })
})

describe('mensagens quando a própria API não responde', () => {
    it('502/503 sem resposta da API dizem que o serviço não respondeu', async () => {
        const { billingErrorMessage } = await import('./billing.js')
        expect(billingErrorMessage({ response: { status: 502, data: '<html>' } }, 'x')).toBe('O serviço não respondeu. Tente novamente em instantes.')
    })
})

describe('ativa com cobrança vencida', () => {
    it('mostra pagamento pendente com o prazo da tolerância, não "próxima cobrança" no passado', async () => {
        const { billingSummary } = await import('./billing.js')
        const summary = billingSummary({ status: 'active', hasAccess: true, currentPeriodEnd: '2020-01-01', graceEndsOn: '2020-01-08' })
        expect(summary.label).toBe('Pagamento pendente')
        expect(summary.detail).toContain('08/01/2020')
    })
})

describe('ativa com cobrança vencida: cartão e sem acesso', () => {
    it('no cartão fala em processamento; sem acesso, diz que está bloqueada', async () => {
        const { billingSummary } = await import('./billing.js')
        expect(billingSummary({ status: 'active', hasAccess: true, billingType: 'CREDIT_CARD', currentPeriodEnd: '2020-01-01', graceEndsOn: '2020-01-08' }).label).toBe('Cobrança em processamento')
        expect(billingSummary({ status: 'active', hasAccess: false, billingType: 'PIX', currentPeriodEnd: '2020-01-01' }).label).toBe('Bloqueada')
    })
})
