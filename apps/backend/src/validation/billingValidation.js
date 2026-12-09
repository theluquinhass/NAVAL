import { DEFAULT_PLAN, PLAN_IDS } from '../services/billingRules.js'
import { isStrictCalendarDate } from './shared.js'

export const CHECKOUT_BILLING_TYPES = ['CREDIT_CARD', 'PIX']
const PLAN_ERROR = 'Escolha o plano: mensal, semestral ou anual.'
const MAX_ASAAS_ID_LENGTH = 100

function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function allSameDigit(digits) {
    return /^(\d)\1+$/.test(digits)
}

function checkDigit(digits, weights) {
    const sum = weights.reduce((total, weight, index) => total + Number(digits[index]) * weight, 0)
    const rest = sum % 11
    return rest < 2 ? 0 : 11 - rest
}

export function isValidCpf(digits) {
    if (!/^\d{11}$/.test(digits) || allSameDigit(digits)) return false
    const first = checkDigit(digits, [10, 9, 8, 7, 6, 5, 4, 3, 2])
    const second = checkDigit(digits, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
    return first === Number(digits[9]) && second === Number(digits[10])
}

export function isValidCnpj(digits) {
    if (!/^\d{14}$/.test(digits) || allSameDigit(digits)) return false
    const first = checkDigit(digits, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
    const second = checkDigit(digits, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
    return first === Number(digits[12]) && second === Number(digits[13])
}

export function validateCheckoutPayload(body) {
    if (!isPlainObject(body)) return { error: 'Informe os dados da assinatura.' }
    if (Object.keys(body).some((key) => !['cpfCnpj', 'billingType', 'plan'].includes(key))) {
        return { error: 'O payload contém campos não permitidos.' }
    }
    const digits = typeof body.cpfCnpj === 'string' ? body.cpfCnpj.replace(/\D/g, '') : ''
    if (!isValidCpf(digits) && !isValidCnpj(digits)) {
        return { error: 'Informe um CPF ou CNPJ válido.' }
    }
    if (!CHECKOUT_BILLING_TYPES.includes(body.billingType)) {
        return { error: 'Escolha a forma de pagamento: cartão ou Pix.' }
    }
    // Older app versions send no plan: they only knew the monthly one.
    const plan = body.plan ?? DEFAULT_PLAN
    if (!PLAN_IDS.includes(plan)) return { error: PLAN_ERROR }
    return { payload: { cpfCnpj: digits, billingType: body.billingType, plan } }
}

export function validatePlanChangePayload(body) {
    if (!isPlainObject(body)) return { error: PLAN_ERROR }
    if (Object.keys(body).some((key) => key !== 'plan')) {
        return { error: 'O payload contém campos não permitidos.' }
    }
    if (!PLAN_IDS.includes(body.plan)) return { error: PLAN_ERROR }
    return { plan: body.plan }
}

function optionalId(value) {
    if (value === undefined || value === null) return { value: null }
    if (typeof value !== 'string' || !value || value.length > MAX_ASAAS_ID_LENGTH) return { error: true }
    return { value }
}

/** Normalizes an Asaas webhook body; unknown events pass through to be ignored. */
export function validateWebhookEvent(body) {
    if (!isPlainObject(body)) return { error: 'Evento inválido.' }
    if (typeof body.id !== 'string' || !body.id || body.id.length > MAX_ASAAS_ID_LENGTH) return { error: 'Evento sem id.' }
    if (typeof body.event !== 'string' || !body.event) return { error: 'Evento sem tipo.' }

    const payment = body.payment
    if (payment === undefined || payment === null) {
        // Subscription events (e.g. SUBSCRIPTION_DELETED) carry the subscription itself.
        const subscriptionId = isPlainObject(body.subscription) ? optionalId(body.subscription.id) : { value: null }
        if (subscriptionId.error) return { error: 'Assinatura inválida.' }
        return { event: { id: body.id, event: body.event, paymentId: null, subscriptionId: subscriptionId.value, dueDate: null, billingType: null, value: null } }
    }
    if (!isPlainObject(payment)) return { error: 'Pagamento inválido.' }

    const paymentId = optionalId(payment.id)
    const subscriptionId = optionalId(payment.subscription)
    if (paymentId.error || subscriptionId.error) return { error: 'Pagamento inválido.' }
    // null is accepted (treated as missing): a 400 here would make Asaas pause
    // the webhook queue for events NAVAL ignores anyway.
    if (payment.dueDate !== undefined && payment.dueDate !== null && !isStrictCalendarDate(payment.dueDate)) {
        return { error: 'Vencimento inválido.' }
    }

    return {
        event: {
            id: body.id,
            event: body.event,
            paymentId: paymentId.value,
            subscriptionId: subscriptionId.value,
            dueDate: payment.dueDate ?? null,
            billingType: typeof payment.billingType === 'string' ? payment.billingType : null,
            // Decides how many months the charge pays for (see monthsPaidBy).
            value: typeof payment.value === 'number' && Number.isFinite(payment.value) ? payment.value : null
        }
    }
}
