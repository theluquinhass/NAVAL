import express from 'express'
import barbershopController from '../controllers/barbershopController.js'
import returnReminderController from '../controllers/returnReminderController.js'

const router = express.Router()

router.post('/profile', barbershopController.createProfile)
router.put('/profile', barbershopController.updateProfile)
router.get('/profile/return-reminder', returnReminderController.getReturnReminderSettingsController)
router.put('/profile/return-reminder', returnReminderController.putReturnReminderSettingsController)

export default router