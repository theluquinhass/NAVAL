import express from 'express'
import controller from '../controllers/notificationController.js'

const router = express.Router()

// New bookings made through the public link (the dashboard polls this).
router.get('/notifications/bookings', controller.getNewBookingsController)

// Push notifications on the owner's devices (Web Push).
router.get('/notifications/push/public-key', controller.getPushPublicKeyController)
router.post('/notifications/push/subscriptions', controller.postPushSubscriptionController)
// DELETE /notifications/push/subscriptions lives in accountRoutes (no subscription gate).
router.post('/notifications/push/test', controller.postPushTestController)

export default router
