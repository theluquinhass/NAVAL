import { Router } from 'express'
import { handleListBarbershops, handleGetBarbershop } from '../controllers/adminController.js'

const adminRoutes = Router()

adminRoutes.get('/admin/barbershops', handleListBarbershops)
adminRoutes.get('/admin/barbershops/:id', handleGetBarbershop)

export default adminRoutes
