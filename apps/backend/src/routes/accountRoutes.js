import { Router } from 'express'
import { deleteAccountController, getAccountExportController } from '../controllers/accountController.js'

// Data rights of the owner (export and account deletion). Mounted without the
// subscription gate: rights do not depend on paying.
const router = Router()

router.get('/account/export', getAccountExportController)
router.delete('/account', deleteAccountController)

export default router
