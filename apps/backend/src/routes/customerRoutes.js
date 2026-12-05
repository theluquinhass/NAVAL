import express from 'express'
import controller from '../controllers/customerController.js'

const router = express.Router()

router.get('/customers', controller.getCustomersController)
router.post('/customers', controller.postCustomerController)
router.get('/customers/:id', controller.getCustomerDetailsController)
router.put('/customers/:id', controller.putCustomerController)
router.patch('/customers/:id', controller.patchCustomerController)
// DELETE /customers/:id lives in accountRoutes (data rights, no subscription gate).
router.post('/customers/:id/reminders', controller.postCustomerReminderController)

export default router
