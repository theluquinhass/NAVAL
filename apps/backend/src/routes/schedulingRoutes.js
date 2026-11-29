import express from 'express'
import controller from '../controllers/schedulingController.js'
import appointmentStatusController from '../controllers/appointmentStatusController.js'

const router = express.Router()

router.get('/working-hours', controller.getWorkingHoursController)
router.put('/working-hours', controller.putWorkingHoursController)
router.get('/appointments', controller.getAppointmentsController)
router.post('/appointments', controller.postPrivateAppointmentController)
router.patch('/appointments/:id/status', appointmentStatusController.patchAppointmentStatusController)

export default router
