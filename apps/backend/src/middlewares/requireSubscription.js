import { getBillingAccess } from '../services/billingAccessService.js'

// Blocks the dashboard API when the barbershop has no access (unpaid, grace
// over or cancellation finished). Owners without a barbershop yet pass through
// so the setup flow still works. Runs after authMiddleware.
const SUBSCRIPTION_CHECKED = Symbol('subscriptionChecked')

export default async function requireSubscription(req, res, next) {
    if (req[SUBSCRIPTION_CHECKED]) return next()
    req[SUBSCRIPTION_CHECKED] = true

    let access
    try {
        access = await getBillingAccess(req.accessToken, req.user.id)
    } catch (error) {
        console.error(`[billing] ${error.message}`, error.cause?.code ?? '', error.cause?.message ?? '')
        return res.status(500).json({ error: 'Não foi possível verificar sua assinatura.', code: 'BILLING_STATUS_FAILED' })
    }

    if (access && !access.hasAccess) {
        return res.status(402).json({
            error: 'Sua assinatura do NAVAL está inativa. Regularize o pagamento para continuar.',
            code: 'SUBSCRIPTION_REQUIRED'
        })
    }
    return next()
}
