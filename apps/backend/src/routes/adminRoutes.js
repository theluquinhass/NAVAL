import { Router } from 'express'
import { handleListBarbershops, handleGetBarbershop, handleUpdateBillingStatus } from '../controllers/adminController.js'

// Mounted under /admin in app.js.
const adminRoutes = Router()

adminRoutes.get('/barbershops', handleListBarbershops)
adminRoutes.get('/barbershops/:id', handleGetBarbershop)
adminRoutes.patch('/billing/:id', handleUpdateBillingStatus)

export default adminRoutes
