import express from 'express'
import barbershopController from '../controllers/barbershopController.js'
import returnReminderController from '../controllers/returnReminderController.js'
import notificationController from '../controllers/notificationController.js'
import bookingPageController from '../controllers/bookingPageController.js'
import requireSubscription from '../middlewares/requireSubscription.js'

const router = express.Router()
// Same limit as the database (202612170001).
const readJpeg = express.raw({ type: 'image/jpeg', limit: 300 * 1024 })

// Profile create/update stay open (setup and a blocked owner's own data);
// return-reminder settings are a paid feature.
router.post('/profile', barbershopController.createProfile)
router.put('/profile', barbershopController.updateProfile)
router.get('/profile/return-reminder', requireSubscription, returnReminderController.getReturnReminderSettingsController)
router.put('/profile/return-reminder', requireSubscription, returnReminderController.putReturnReminderSettingsController)
router.get('/profile/notifications', requireSubscription, notificationController.getNotificationSettingsController)
router.put('/profile/notifications', requireSubscription, notificationController.putNotificationSettingsController)
router.get('/profile/booking-page', requireSubscription, bookingPageController.getBookingPageController)
router.put('/profile/booking-page', requireSubscription, bookingPageController.putBookingPageController)
router.put('/profile/booking-page/images/:kind', requireSubscription, readJpeg, bookingPageController.handleImageUploadError, bookingPageController.putBookingImageController)
router.delete('/profile/booking-page/images/:kind', requireSubscription, bookingPageController.deleteBookingImageController)

export default router
