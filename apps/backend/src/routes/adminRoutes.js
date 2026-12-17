import { Router } from 'express'
import { handleListBarbershops, handleGetBarbershop, handleUpdateBillingStatus, handleGrantFreeDays, handleRemoveBookingImage } from '../controllers/adminController.js'

// Mounted under /admin in app.js.
const adminRoutes = Router()

adminRoutes.get('/barbershops', handleListBarbershops)
adminRoutes.get('/barbershops/:id', handleGetBarbershop)
adminRoutes.patch('/billing/:id', handleUpdateBillingStatus)
adminRoutes.post('/billing/:id/free-days', handleGrantFreeDays)
adminRoutes.delete('/barbershops/:id/images/:kind', handleRemoveBookingImage)

export default adminRoutes
