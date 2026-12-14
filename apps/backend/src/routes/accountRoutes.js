import { Router } from 'express'
import { deleteAccountController, getAccountExportController } from '../controllers/accountController.js'
import { deleteCustomerController } from '../controllers/customerController.js'
import { deletePushSubscriptionController } from '../controllers/notificationController.js'

// Data rights (export, account deletion and erasing a customer on their
// request, LGPD art. 18) and turning push off on a device (logout of a blocked
// owner). Mounted without the subscription gate: these do not depend on paying.
const router = Router()

router.get('/account/export', getAccountExportController)
router.delete('/account', deleteAccountController)
router.delete('/customers/:id', deleteCustomerController)
router.delete('/notifications/push/subscriptions', deletePushSubscriptionController)

export default router
