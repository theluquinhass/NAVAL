import express from 'express'
import controller from '../controllers/schedulingController.js'
import shareController from '../controllers/shareController.js'

const router = express.Router()

router.get('/booking/:slug/availability', controller.getPublicAvailabilityController)
router.post('/booking/:slug/appointments', controller.postPublicAppointmentController)
// Link previews (WhatsApp etc.); nginx routes only preview bots here.
router.get('/share/book/:slug', shareController.getBookingShareController)

export default router
