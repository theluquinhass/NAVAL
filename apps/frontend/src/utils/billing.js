import { fortalezaToday } from './dashboard.js'

// Display rules for the NAVAL subscription. Access is decided by the API.

export const SUBSCRIPTION_PRICE_LABEL = 'R$ 35,00/mês'

// Every new barbershop starts on this free trial (migration 202612080001).
export const SIGNUP_TRIAL_DAYS = 30
export const SIGNUP_TRIAL_LABEL = `${SIGNUP_TRIAL_DAYS} dias grátis, sem cartão`

// How often a screen waiting for Asaas (payment or card) asks for the status.
export const BILLING_POLL_INTERVAL_MS = 5_000

const PAYMENT_SERVICE_DOWN = 'O serviço de pagamento não respondeu. Tente novamente em instantes.'

// Status-specific messages for getErrorMessage (5xx would otherwise be generic).
// 409 is left out: the API explains it (already active / checkout in progress).
export const CHECKOUT_ERROR_MESSAGES = {
    502: PAYMENT_SERVICE_DOWN,
    503: 'A cobrança ainda não está disponível. Tente novamente mais tarde.'
}

export const CANCEL_ERROR_MESSAGES = {
    409: 'Não há assinatura ativa para cancelar.',
    502: PAYMENT_SERVICE_DOWN,
    503: 'A cobrança ainda não está disponível. Tente novamente mais tarde.'
}

export const REFUND_ERROR_MESSAGES = {
    502: 'O plano foi cancelado, mas o Asaas não conseguiu devolver o valor agora. Tente de novo em alguns minutos ou fale com o suporte: a devolução está garantida.',
    503: 'A cobrança ainda não está disponível. Tente novamente mais tarde.'
}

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

/** Why free days cannot be given to this subscription, or null (same rules as the API). */
export function freeDaysBlockedReason(sub) {
    if (sub?.status === 'exempt') return 'Barbearia isenta: já não paga nada.'
    if (sub?.status === 'past_due') return 'Pagamento em atraso: regularize antes de dar dias grátis.'
    if (sub?.asaas_checkout_id) return 'O dono está cadastrando o cartão no Asaas. Tente depois que o cadastro terminar.'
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
export function billingSummary(billing) {
    const status = billing?.status
    if (status === 'exempt') return { label: 'Isenta', tone: 'success', detail: 'Sua conta não paga mensalidade.' }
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
        return { label: 'Bloqueada', tone: 'danger', detail: 'A mensalidade não foi paga e o painel foi bloqueado.' }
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
            ? { label: 'Cancelada', tone: 'neutral', detail: `Você não será mais cobrado. O acesso termina em ${formatDateOnly(billing.currentPeriodEnd)}.` }
            : { label: 'Cancelada', tone: 'danger', detail: 'O plano foi cancelado e o acesso terminou.' }
    }
    return { label: 'Aguardando pagamento', tone: 'warning', detail: 'Pague a primeira mensalidade para liberar o painel.' }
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
