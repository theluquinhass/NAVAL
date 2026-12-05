import { Router } from 'express'
import { deleteAccountController, getAccountExportController } from '../controllers/accountController.js'
import { deleteCustomerController } from '../controllers/customerController.js'

// Data rights (export, account deletion and erasing a customer on their
// request, LGPD art. 18). Mounted without the subscription gate: rights do not
// depend on paying.
const router = Router()

router.get('/account/export', getAccountExportController)
router.delete('/account', deleteAccountController)
router.delete('/customers/:id', deleteCustomerController)

export default router
