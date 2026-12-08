import express from 'express'
import controller from '../controllers/billingController.js'

// Authenticated and NOT behind requireSubscription: a blocked owner must be
// able to see the status, pay and cancel.
const router = express.Router()

router.get('/billing', controller.getBillingController)
router.post('/billing/checkout', controller.postCheckoutController)
router.post('/billing/cancel', controller.postCancelController)
// Switches plan from the next charge on (nothing charged or refunded now).
router.post('/billing/plan', controller.postPlanController)
// Withdrawal within 7 days (CDC, art. 49): full refund of the first payment.
router.get('/billing/refund', controller.getRefundController)
router.post('/billing/refund', controller.postRefundController)

export const webhookRouter = express.Router()
// Public: Asaas authenticates with the asaas-access-token header.
webhookRouter.post('/webhooks/asaas', controller.asaasWebhookController)
// Public: the owner's browser comes back from the Asaas Checkout without a token.
webhookRouter.get('/billing/return', controller.checkoutReturnController)
webhookRouter.get('/billing/return/paid', controller.paymentReturnController)

export default router
