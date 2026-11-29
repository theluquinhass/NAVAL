import express from 'express'
import barbershopController from '../controllers/barbershopController.js'
import returnReminderController from '../controllers/returnReminderController.js'
import requireSubscription from '../middlewares/requireSubscription.js'

const router = express.Router()

// Profile create/update stay open (setup and a blocked owner's own data);
// return-reminder settings are a paid feature.
router.post('/profile', barbershopController.createProfile)
router.put('/profile', barbershopController.updateProfile)
router.get('/profile/return-reminder', requireSubscription, returnReminderController.getReturnReminderSettingsController)
router.put('/profile/return-reminder', requireSubscription, returnReminderController.putReturnReminderSettingsController)

export default router
