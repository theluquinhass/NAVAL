import express from 'express'
import controller from '../controllers/notificationController.js'

const router = express.Router()

// New bookings made through the public link (the dashboard polls this).
router.get('/notifications/bookings', controller.getNewBookingsController)

export default router
