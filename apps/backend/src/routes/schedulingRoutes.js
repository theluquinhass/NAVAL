import express from 'express'
import controller from '../controllers/schedulingController.js'
import appointmentStatusController from '../controllers/appointmentStatusController.js'
import scheduleBlockController from '../controllers/scheduleBlockController.js'

const router = express.Router()

router.get('/working-hours', controller.getWorkingHoursController)
router.put('/working-hours', controller.putWorkingHoursController)
router.get('/appointments', controller.getAppointmentsController)
router.post('/appointments', controller.postPrivateAppointmentController)
router.patch('/appointments/:id/status', appointmentStatusController.patchAppointmentStatusController)
router.get('/schedule-blocks', scheduleBlockController.getScheduleBlocks)
router.post('/schedule-blocks', scheduleBlockController.postScheduleBlock)
router.delete('/schedule-blocks/:id', scheduleBlockController.deleteScheduleBlock)

export default router
