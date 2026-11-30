import { Router } from 'express'
import { handleListBarbershops, handleGetBarbershop, handleUpdateBillingStatus } from '../controllers/adminController.js'

const adminRoutes = Router()

adminRoutes.get('/admin/barbershops', handleListBarbershops)
adminRoutes.get('/admin/barbershops/:id', handleGetBarbershop)
adminRoutes.patch('/admin/billing/:id', handleUpdateBillingStatus)

export default adminRoutes
