import express from 'express'
import controller from '../controllers/schedulingController.js'
import shareController from '../controllers/shareController.js'
import bookingPageController from '../controllers/bookingPageController.js'

const router = express.Router()

router.get('/booking/:slug/availability', controller.getPublicAvailabilityController)
router.get('/booking/:slug/images/:kind', bookingPageController.getPublicBookingImageController)
router.post('/booking/:slug/appointments', controller.postPublicAppointmentController)
// Link previews (WhatsApp etc.); nginx routes only preview bots here.
router.get('/share/book/:slug', shareController.getBookingShareController)

export default router
