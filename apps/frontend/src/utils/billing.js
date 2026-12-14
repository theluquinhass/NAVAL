import { fortalezaToday, getErrorMessage } from './dashboard.js'

// Display rules for the NAVAL subscription. Access is decided by the API.

// Same prices and cycles as the API (billingRules.PLANS); the API charges.
export const PLANS = [
    { id: 'monthly', label: 'Mensal', price: '35.00', months: 1, period: 'mês', renews: 'todo mês' },
    { id: 'semiannual', label: 'Semestral', price: '175.00', months: 6, period: 'semestre', renews: 'a cada 6 meses', highlight: 'Mais escolhido', deal: 'Pague 5, leve 6' },
    { id: 'yearly', label: 'Anual', price: '315.00', months: 12, period: 'ano', renews: 'todo ano', deal: 'Pague 9, leve 12' }
]
export const DEFAULT_PLAN = 'monthly'
// Pre-selected on the subscribe form.
export const SUGGESTED_PLAN = 'semiannual'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
/** 12.5 or '12.50' -> 'R$ 12,50' (with a regular space). */
export function formatBrl(value) {
    return brl.format(Number(value)).replace(/\s/g, ' ')
}

/** The plan with this id; unknown or missing ids are the monthly plan. */
export function planOf(planId) {
    return PLANS.find((plan) => plan.id === planId) ?? PLANS[0]
}

/** 'R$ 175,00/semestre' */
export function planPriceLabel(planId) {
    const plan = planOf(planId)
    return `${formatBrl(plan.price)}/${plan.period}`
}

/** Price per month, rounded to cents: 'R$ 29,17/mês'. */
export function planMonthlyLabel(planId) {
    const plan = planOf(planId)
    return `${formatBrl(Math.round((Number(plan.price) * 100) / plan.months) / 100)}/mês`
}

/** How much the plan saves over paying monthly for the same period, in reais (0 for monthly). */
export function planSavings(planId) {
    const plan = planOf(planId)
    return (Number(PLANS[0].price) * 100 * plan.months - Number(plan.price) * 100) / 100
}

/** Text used in the Terms: 'R$ 175,00 a cada 6 meses (R$ 29,17 por mês)'. */
export function planTermsLabel(planId) {
    const plan = planOf(planId)
    if (plan.months === 1) return `${formatBrl(plan.price)} por mês`
    const perMonth = planMonthlyLabel(planId).replace('/mês', ' por mês')
    const every = plan.months === 12 ? 'por ano' : plan.renews
    return `${formatBrl(plan.price)} ${every} (${perMonth})`
}

/** Cheapest price per month among the plans: 'R$ 26,25/mês'. */
export const LOWEST_MONTHLY_LABEL = planMonthlyLabel('yearly')

// Every new barbershop starts on this free trial (migration 202612080001).
export const SIGNUP_TRIAL_DAYS = 30
export const SIGNUP_TRIAL_LABEL = `${SIGNUP_TRIAL_DAYS} dias grátis, sem cartão`

// How often a screen waiting for Asaas (payment or card) asks for the status.
export const BILLING_POLL_INTERVAL_MS = 5_000

/**
 * Message for a failed billing request. The API answers each case with its
 * own pt-BR text and code (e.g. REFUND_FAILED only after the plan really was
 * canceled), so that text is shown; a fixed text per HTTP status would tell
 * the owner the wrong thing (a 502 can also mean nothing changed).
 */
export function billingErrorMessage(error, fallback) {
    const data = error?.response?.data
    if (data?.code && typeof data.error === 'string' && data.error) return data.error
    // 502/503 without the API's answer: the API itself is restarting or down.
    return getErrorMessage(error, fallback, { 502: SERVICE_DOWN, 503: SERVICE_DOWN })
}

const SERVICE_DOWN = 'O serviço não respondeu. Tente novamente em instantes.'

// The dashboard banner turns into a warning in the last days of a trial.
export const TRIAL_WARNING_DAYS = 7
const DAY_MS = 86_400_000

// Free days the admin gives a barbershop (the API validates the same range).
export const MIN_FREE_DAYS = 1
export const MAX_FREE_DAYS = 365

/** 'YYYY-MM-DD' + n days (calendar math, no time zone drift). */
export function addDaysTo(isoDate, days) {
    const date = new Date(`${isoDate}T00:00:00Z`)
    date.setUTCDate(date.getUTCDate() + days)
    return date.toISOString().slice(0, 10)
}

// The Asaas card checkout lives 60 minutes (plus a margin), as in the API.
const CHECKOUT_OPEN_MS = 70 * 60 * 1000

/** Whether the barbershop's card checkout may still be finished (same rule as the API). */
export function isCheckoutOpen(sub, now = Date.now()) {
    if (!sub?.asaas_checkout_id || !sub.asaas_checkout_created_at) return false
    return Date.parse(sub.asaas_checkout_created_at) + CHECKOUT_OPEN_MS > now
}

/** Why free days cannot be given to this subscription, or null (same rules as the API). */
export function freeDaysBlockedReason(sub) {
    if (sub?.status === 'exempt') return 'Barbearia isenta: já não paga nada.'
    if (sub?.status === 'past_due') return 'Pagamento em atraso: regularize antes de dar dias grátis.'
    if (isCheckoutOpen(sub)) return 'O dono está cadastrando o cartão no Asaas. Tente depois que o cadastro terminar.'
    return null
}

/**
 * Preview of `days` free days, mirroring adminFreeDaysPlan in the API:
 * { kind: 'charge' | 'period' | 'trial', date, dropsCharge }.
 */
export function freeDaysOutcome(sub, days, today = fortalezaToday()) {
    const end = sub?.current_period_end ? String(sub.current_period_end).slice(0, 10) : null
    if (sub?.status === 'active' && end) {
        return { kind: sub.asaas_subscription_id ? 'charge' : 'period', date: addDaysTo(end, days), dropsCharge: false }
    }
    if (sub?.status === 'trial' && end && end >= today) return { kind: 'trial', date: addDaysTo(end, days), dropsCharge: false }
    if (sub?.status === 'canceled' && end && end > today) return { kind: 'period', date: addDaysTo(end, days), dropsCharge: false }
    return {
        kind: 'trial',
        date: addDaysTo(today, days - 1),
        dropsCharge: Boolean(sub?.asaas_subscription_id)
    }
}

/** Whole days from today until the trial's last day (0 = last day), or null. */
export function trialDaysLeft(endDate, today = fortalezaToday()) {
    if (!endDate) return null
    return Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS)
}

export const BILLING_TYPE_LABELS = {
    CREDIT_CARD: 'Cartão de crédito',
    PIX: 'Pix'
}

/** 'YYYY-MM-DD' -> 'DD/MM/YYYY' (date-only values have no time zone). */
export function formatDateOnly(value) {
    if (!value) return ''
    const [year, month, day] = value.split('-')
    return `${day}/${month}/${year}`
}

/** Timestamp (e.g. created_at) -> 'DD/MM/YYYY' of that instant in Fortaleza. */
export function formatTimestampDate(value) {
    if (!value) return ''
    return formatDateOnly(fortalezaToday(value))
}

/** @returns {{ label: string, tone: 'success'|'warning'|'danger'|'neutral'|'brand', detail: string }} */
/**
 * Last day with access of a canceled plan: billing_has_access() keeps a
 * canceled plan only while current_period_end > today (that day is the next
 * charge that will not happen), so access ends the day before.
 */
export function lastCanceledDay(currentPeriodEnd) {
    return currentPeriodEnd ? addDaysTo(String(currentPeriodEnd).slice(0, 10), -1) : null
}

export function billingSummary(billing) {
    const status = billing?.status
    if (status === 'exempt') return { label: 'Isenta', tone: 'success', detail: 'Sua conta não paga assinatura.' }
    if (status === 'active' && billing.needsSubscription && billing.cardPending) {
        return {
            label: 'Cartão em confirmação',
            tone: 'warning',
            detail: `Estamos confirmando seu cartão com o Asaas. Nada é cobrado agora: a primeira cobrança será em ${formatDateOnly(billing.currentPeriodEnd)}.`
        }
    }
    if (status === 'active' && billing.needsSubscription) {
        return {
            label: 'Ativa',
            tone: 'warning',
            // graceEndsOn: the real last day (period end + tolerance), even when the period already ended.
            detail: `Seu acesso está liberado até ${formatDateOnly(billing.graceEndsOn ?? billing.currentPeriodEnd)}, sem cobrança agendada. Assine para continuar depois dessa data.`
        }
    }
    if (status === 'active' && billing.currentPeriodEnd && String(billing.currentPeriodEnd).slice(0, 10) < fortalezaToday()) {
        if (!billing.hasAccess) {
            return { label: 'Bloqueada', tone: 'danger', detail: 'A cobrança venceu e não foi paga, e o painel foi bloqueado. Pague a cobrança em aberto para liberar.' }
        }
        const until = formatDateOnly(billing.graceEndsOn ?? billing.currentPeriodEnd)
        return billing.billingType === 'CREDIT_CARD'
            ? { label: 'Cobrança em processamento', tone: 'warning', detail: `A cobrança no cartão está sendo processada. Se não for aprovada até ${until}, o painel é bloqueado.` }
            : { label: 'Pagamento pendente', tone: 'warning', detail: `A cobrança venceu. Pague até ${until} para o painel não ser bloqueado.` }
    }
    if (status === 'active') {
        return { label: 'Ativa', tone: 'success', detail: `Próxima cobrança em ${formatDateOnly(billing.currentPeriodEnd)}.` }
    }
    if (status === 'past_due' && billing.hasAccess) {
        return {
            label: 'Pagamento em atraso',
            tone: 'warning',
            detail: `Pague até ${formatDateOnly(billing.graceEndsOn)} para o painel não ser bloqueado.`
        }
    }
    if (status === 'past_due') {
        return { label: 'Bloqueada', tone: 'danger', detail: 'O pagamento da assinatura não foi feito e o painel foi bloqueado.' }
    }
    if (status === 'trial' && !billing.hasAccess) {
        return { label: 'Teste encerrado', tone: 'danger', detail: 'O teste grátis terminou. Assine para continuar usando o NAVAL.' }
    }
    if ((status === 'canceled' || status === 'trial') && billing.cardPending && billing.hasAccess) {
        return {
            label: 'Cartão em confirmação',
            tone: 'warning',
            detail: `Estamos confirmando seu cartão com o Asaas. Nada é cobrado agora: a primeira cobrança será em ${formatDateOnly(billing.currentPeriodEnd)}.`
        }
    }
    if (status === 'trial') {
        return {
            label: 'Teste grátis',
            tone: 'brand',
            detail: `Seu teste grátis vai até ${formatDateOnly(billing.currentPeriodEnd)}. Assine antes para não perder o acesso: a primeira cobrança fica para esse dia, nunca antes.`
        }
    }
    if (status === 'canceled') {
        return billing.hasAccess
            ? { label: 'Cancelada', tone: 'neutral', detail: `Você não será mais cobrado. Seu último dia de acesso é ${formatDateOnly(lastCanceledDay(billing.currentPeriodEnd))}.` }
            : { label: 'Cancelada', tone: 'danger', detail: 'O plano foi cancelado e o acesso terminou.' }
    }
    return { label: 'Aguardando pagamento', tone: 'warning', detail: 'Pague a primeira cobrança para liberar o painel.' }
}

export function canCancel(billing) {
    return billing?.status === 'active' || billing?.status === 'past_due'
}

export function documentDigits(value) {
    return (value || '').replace(/\D/g, '').slice(0, 14)
}

/** Progressive CPF (000.000.000-00) or CNPJ (00.000.000/0000-00) mask. */
export function formatCpfCnpj(value) {
    const digits = documentDigits(value)
    if (digits.length <= 11) {
        return digits
            .replace(/^(\d{3})(\d)/, '$1.$2')
            .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
            .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2')
    }
    return digits
        .replace(/^(\d{2})(\d)/, '$1.$2')
        .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
        .replace(/\.(\d{3})(\d)/, '.$1/$2')
        .replace(/(\d{4})(\d{1,2})$/, '$1-$2')
}

export function isPlausibleDocument(value) {
    const length = documentDigits(value).length
    return length === 11 || length === 14
}

/** Payment links from the API are only rendered over HTTPS; anything else is treated as missing. */
export function safePaymentUrl(value) {
    if (typeof value !== 'string' || !value) return null
    try {
        return new URL(value).protocol === 'https:' ? value : null
    } catch {
        return null
    }
}

/**
 * billing_subscriptions.barbershop_id is the primary key, so PostgREST embeds
 * it as an object (one-to-one). Older responses used an array; accept both.
 */
export function subscriptionOf(barbershop) {
    const embedded = barbershop?.billing_subscriptions
    if (Array.isArray(embedded)) return embedded[0] ?? null
    return embedded ?? null
}
