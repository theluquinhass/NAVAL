import { Router } from 'express'
import { getAcceptancesController, getLegalVersionsController, postAcceptancesController } from '../controllers/legalController.js'

// Public list of the published legal documents (no auth).
export const publicLegalRouter = Router()
publicLegalRouter.get('/legal/versions', getLegalVersionsController)

// Acceptances of the signed-in owner. No subscription gate: acceptance comes
// before contracting.
const router = Router()
router.get('/legal/acceptances', getAcceptancesController)
router.post('/legal/acceptances', postAcceptancesController)

export default router
