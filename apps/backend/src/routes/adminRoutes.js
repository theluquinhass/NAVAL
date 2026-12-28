import { Router } from 'express'
import { handleListBarbershops, handleGetBarbershop, handleUpdateBillingStatus, handleGrantFreeDays, handleRemoveBookingImage } from '../controllers/adminController.js'
import { handleCreateReferral, handleGetReferral, handleListReferrals, handleUpdateReferral } from '../controllers/adminReferralController.js'

// Mounted under /admin in app.js.
const adminRoutes = Router()

adminRoutes.get('/barbershops', handleListBarbershops)
adminRoutes.get('/barbershops/:id', handleGetBarbershop)
adminRoutes.patch('/billing/:id', handleUpdateBillingStatus)
adminRoutes.post('/billing/:id/free-days', handleGrantFreeDays)
adminRoutes.delete('/barbershops/:id/images/:kind', handleRemoveBookingImage)
adminRoutes.get('/referrals', handleListReferrals)
adminRoutes.post('/referrals', handleCreateReferral)
adminRoutes.get('/referrals/:id', handleGetReferral)
adminRoutes.patch('/referrals/:id', handleUpdateReferral)

export default adminRoutes
