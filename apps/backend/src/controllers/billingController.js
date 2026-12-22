import { createHash, timingSafeEqual } from 'node:crypto'
import { getAppOrigin, getAsaasConfig } from '../config/billing.js'
import { cancelSubscription, changePlan, getBilling, getRefundEligibility, handleWebhookEvent, refundFirstPayment, startCheckout } from '../services/billingService.js'
import { validateCheckoutPayload, validatePlanChangePayload, validateWebhookEvent } from '../validation/billingValidation.js'

const ERRORS = {
    BARBERSHOP_NOT_FOUND: [404, 'Perfil da barbearia não encontrado.'],
    ALREADY_SUBSCRIBED: [409, 'Sua assinatura já está ativa.'],
    PAYMENT_ALREADY_RECEIVED: [409, 'Recebemos o seu pagamento. Atualize a página: o acesso já foi liberado.'],
    CARD_ALREADY_REGISTERED: [409, 'Seu cartão já foi cadastrado no Asaas. Atualize a página: a assinatura já está ativa.'],
    CHECKOUT_IN_PROGRESS: [409, 'Já existe uma cobrança sendo gerada. Aguarde alguns segundos e atualize a página.'],
    NOTHING_TO_CANCEL: [409, 'Não há assinatura ativa para cancelar.'],
    PLAN_CHANGE_NOT_ALLOWED: [409, 'Só dá para trocar de plano com a assinatura ativa e em dia.'],
    SAME_PLAN: [409, 'Você já está neste plano.'],
    PLAN_CHANGE_FAILED: [502, 'O serviço de pagamento não confirmou a troca. Seu plano continua o mesmo; tente de novo em instantes.'],
    PLAN_CHANGE_UNCERTAIN: [502, 'Não foi possível confirmar a troca de plano com o serviço de pagamento. Atualize a página e confira o plano antes de tentar de novo.'],
    NOT_REFUNDABLE: [409, 'O prazo de 7 dias para desistir terminou ou este pagamento já foi devolvido.'],
    REFUND_FAILED: [502, 'O plano foi cancelado, mas o Asaas não conseguiu devolver o valor agora. Tente de novo em alguns minutos ou fale com o suporte: a devolução está garantida.'],
    BILLING_NOT_CONFIGURED: [503, 'A cobrança ainda não está configurada. Tente novamente mais tarde.'],
    CARD_CHECKOUT_NOT_CONFIGURED: [503, 'A reativação com cartão ainda não está disponível. Tente novamente mais tarde ou escolha Pix.'],
    ASAAS_UNAVAILABLE: [502, 'O serviço de pagamento não respondeu. Tente novamente em instantes.']
}

function handleBillingError(error, res) {
    const known = ERRORS[error.message]
    if (known) return res.status(known[0]).json({ error: known[1], code: error.message })
    if (error.message === 'PAYMENT_DATA_REJECTED') {
        return res.status(422).json({
            error: 'O serviço de pagamento recusou os dados. Confira o CPF ou CNPJ.',
            code: 'PAYMENT_DATA_REJECTED'
        })
    }
    if (error.message === 'ASAAS_REQUEST_FAILED' && error.cause?.status === 400) {
        console.error('[billing] Asaas refused the request', error.cause?.message ?? '')
        return res.status(422).json({
            error: 'O serviço de pagamento recusou a operação. Tente de novo ou fale com o suporte.',
            code: 'PAYMENT_REJECTED'
        })
    }
    console.error(`[billing] ${error.message}`, error.cause?.status ?? error.cause?.code ?? '', error.cause?.message ?? '')
    return res.status(500).json({ error: 'Não foi possível concluir a operação de assinatura.', code: 'BILLING_FAILED' })
}

export async function getBillingController(req, res) {
    try {
        return res.status(200).json({ billing: await getBilling(req.accessToken) })
    } catch (error) {
        return handleBillingError(error, res)
    }
}

export async function postCheckoutController(req, res) {
    const validation = validateCheckoutPayload(req.body)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })
    try {
        return res.status(201).json(await startCheckout(req.accessToken, req.user, validation.payload))
    } catch (error) {
        return handleBillingError(error, res)
    }
}

export async function postCancelController(req, res) {
    try {
        return res.status(200).json({ billing: await cancelSubscription(req.accessToken, req.user.id) })
    } catch (error) {
        return handleBillingError(error, res)
    }
}

export async function postPlanController(req, res) {
    const validation = validatePlanChangePayload(req.body)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })
    try {
        return res.status(200).json({ billing: await changePlan(req.accessToken, req.user.id, validation.plan) })
    } catch (error) {
        return handleBillingError(error, res)
    }
}

export async function getRefundController(req, res) {
    try {
        return res.status(200).json({ refund: await getRefundEligibility(req.accessToken) })
    } catch (error) {
        return handleBillingError(error, res)
    }
}

export async function postRefundController(req, res) {
    try {
        const { refundStatus, billing } = await refundFirstPayment(req.accessToken, req.user.id)
        if (refundStatus === 'pending') {
            // Usually waits for approval in the Asaas panel (critical action).
            console.warn('[billing] refund pending in Asaas: approve it in the Asaas panel')
        }
        return res.status(200).json({ billing, refundStatus })
    } catch (error) {
        if (error.message === 'REFUND_FAILED') {
            // The plan is already canceled; the owner (or support) retries the refund.
            console.error('[billing] refund failed', error.cause?.cause?.status ?? '', error.cause?.cause?.message ?? '')
        }
        return handleBillingError(error, res)
    }
}

function digest(value) {
    return createHash('sha256').update(String(value)).digest()
}

export function isValidWebhookToken(received, expected) {
    if (!expected || typeof received !== 'string' || !received) return false
    return timingSafeEqual(digest(received), digest(expected))
}

export async function asaasWebhookController(req, res) {
    const { webhookToken } = getAsaasConfig()
    if (!webhookToken) {
        return res.status(503).json({ error: 'Webhook não configurado.', code: 'BILLING_NOT_CONFIGURED' })
    }
    if (!isValidWebhookToken(req.get('asaas-access-token'), webhookToken)) {
        return res.status(401).json({ error: 'Token do webhook inválido.', code: 'INVALID_WEBHOOK_TOKEN' })
    }
    const validation = validateWebhookEvent(req.body)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })

    try {
        const result = await handleWebhookEvent(validation.event)
        return res.status(200).json({ received: true, ...result })
    } catch (error) {
        // 5xx makes Asaas retry the delivery later.
        console.error(`[billing-webhook] ${error.message}`, error.cause?.code ?? '', error.cause?.message ?? '')
        return res.status(500).json({ error: 'Falha ao processar o evento.', code: 'WEBHOOK_FAILED' })
    }
}

// Public: Asaas sends the owner here when they leave the card checkout without
// finishing (it only accepts https URLs), back to the billing tab to try again.
// Fixed destination, so it cannot be abused as an open redirect.
export function checkoutReturnController(req, res) {
    return res.redirect(302, `${getAppOrigin()}/dashboard/settings?tab=billing`)
}

// Asaas sends the owner here after a successful payment (Pix, card on the
// invoice or the reactivation checkout). Fixed target: no open redirect.
export function paymentReturnController(req, res) {
    return res.redirect(302, `${getAppOrigin()}/dashboard`)
}

export default {
    checkoutReturnController,
    paymentReturnController,
    getBillingController,
    postCheckoutController,
    postCancelController,
    postPlanController,
    getRefundController,
    postRefundController,
    asaasWebhookController
}
