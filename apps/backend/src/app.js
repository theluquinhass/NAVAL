import express from 'express'
import cors from 'cors'

import { createUserClient } from './config/supabase.js'
import authMiddleware from './middlewares/authMiddleware.js'
import { requestTiming } from './middlewares/timing.js'
import { createRateLimit } from './middlewares/rateLimit.js'
import { isValidWebhookToken } from './controllers/billingController.js'
import { getAsaasConfig } from './config/billing.js'
import { createAccessLog } from './middlewares/accessLog.js'
import { rejectUnknownRoutes } from './middlewares/knownRoutes.js'
import { findProfileForUser } from './services/barbershopService.js'
import barbershopRoutes from './routes/barbershopRoutes.js'
import serviceRoutes from './routes/serviceRoutes.js'
import schedulingRoutes from './routes/schedulingRoutes.js'
import publicBookingRoutes from './routes/publicBookingRoutes.js'
import customerRoutes from './routes/customerRoutes.js'
import financeRoutes from './routes/financeRoutes.js'
import productRoutes from './routes/productRoutes.js'
import dashboardRoutes from './routes/dashboardRoutes.js'
import notificationRoutes from './routes/notificationRoutes.js'
import billingRoutes, { webhookRouter } from './routes/billingRoutes.js'
import adminRoutes from './routes/adminRoutes.js'
import accountRoutes from './routes/accountRoutes.js'
import legalRoutes, { publicLegalRouter } from './routes/legalRoutes.js'
import requireSubscription from './middlewares/requireSubscription.js'
import adminAuthMiddleware from './middlewares/adminAuthMiddleware.js'
import { getBillingAccess } from './services/billingAccessService.js'

const app = express()

// Behind nginx/Docker the client IP comes in X-Forwarded-For. Trust it only
// from private networks so a client on the internet cannot spoof its IP to
// dodge the rate limits. TRUST_PROXY overrides it (e.g. a managed proxy).
app.set('trust proxy', process.env.TRUST_PROXY || 'loopback, linklocal, uniquelocal')
app.disable('x-powered-by')

const configuredOrigins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

if (process.env.NODE_ENV === 'production' && configuredOrigins.length === 0) {
    throw new Error('CORS_ORIGIN é obrigatório em produção: informe uma lista de origens separadas por vírgula.')
}
// '*' would accept any site and send owners back to localhost after checkout
// (getAppOrigin uses the first origin), so production needs the real domain.
if (process.env.NODE_ENV === 'production' && configuredOrigins.includes('*')) {
    throw new Error('CORS_ORIGIN não pode ser * em produção: informe o domínio do app (ex.: https://app.seudominio.com.br).')
}

const allowedOrigins = configuredOrigins.length > 0
    ? configuredOrigins
    : ['http://localhost:5173']

function isOriginAllowed(origin) {
    return allowedOrigins.includes('*') || allowedOrigins.includes(origin)
}

app.use(cors({
    origin(origin, callback) {
        if (!origin || isOriginAllowed(origin)) return callback(null, true)
        return callback(new Error('CORS_ORIGIN_NOT_ALLOWED'))
    }
}))

app.use(express.json())
app.use(requestTiming)

// Liveness probe for Docker/hosting health checks. Public and registered before the
// auth-protected routers, which would otherwise answer 401.
app.get('/health', (req, res) => {
    return res.status(200).json({ status: 'ok' })
})

// Access records kept for 6 months (Marco Civil, art. 15). Registered after
// /health so the container health checks do not fill the log.
if (process.env.ACCESS_LOG_DIR) {
    app.use(createAccessLog({ dir: process.env.ACCESS_LOG_DIR }))
}

// Public and payment endpoints: limit abuse (fake bookings filling the
// agenda, webhook floods, checkout spam that calls Asaas).
const MINUTE = 60_000
const bookingWriteLimit = createRateLimit({ windowMs: MINUTE, max: 10 })
const bookingReadLimit = createRateLimit({ windowMs: MINUTE, max: 120 })
// The photos have their own budget: phones on the same carrier share an IP, and
// loading images must not use up the requests that list the free times.
const bookingImageLimit = createRateLimit({ windowMs: MINUTE, max: 240 })
const READ_METHODS = new Set(['GET', 'HEAD'])
app.use('/booking', (req, res, next) => {
    if (!READ_METHODS.has(req.method)) return bookingWriteLimit(req, res, next)
    return (/^\/[^/]+\/images\//i.test(req.path) ? bookingImageLimit : bookingReadLimit)(req, res, next)
})
// Each upload writes up to 300 KB to the database.
app.use('/profile/booking-page/images', createRateLimit({ windowMs: MINUTE, max: 20 }))
// Asaas delivers from a few IPs and drains its whole queue at once after an
// outage: a request with the right webhook token is never rate limited (the
// token check is constant-time); only unauthenticated attempts are.
const webhookLimit = createRateLimit({ windowMs: MINUTE, max: 120 })
app.use('/webhooks', (req, res, next) => (
    isValidWebhookToken(req.get('asaas-access-token'), getAsaasConfig().webhookToken) ? next() : webhookLimit(req, res, next)
))
app.use('/share', createRateLimit({ windowMs: MINUTE, max: 120 }))
app.use('/billing/checkout', createRateLimit({ windowMs: MINUTE, max: 20 }))
app.use('/account', createRateLimit({ windowMs: MINUTE, max: 10 }))
app.use('/billing/refund', createRateLimit({ windowMs: MINUTE, max: 10 }))
// Each plan change makes up to 4 Asaas calls, and the Asaas limit is per account.
app.use('/billing/plan', createRateLimit({ windowMs: MINUTE, max: 10 }))

app.use(publicBookingRoutes)
app.use(publicLegalRouter)
app.use(webhookRouter)

// Profile and billing stay reachable for a blocked owner (status and payment).
app.get('/profile', authMiddleware, async (req, res) => {
    const { data, error } = await findProfileForUser(createUserClient(req.accessToken), req.user.id)

    if (error) {
        return res.status(500).json({
            error: 'Erro ao buscar Perfil',
            code: 'PROFILE_READ_FAILED'
        })
    }

    let billing = null
    if (data) {
        try {
            billing = await getBillingAccess(req.accessToken, req.user.id)
        } catch (billingError) {
            // The API still enforces access (402); the panel just cannot show it.
            console.error(`[billing] ${billingError.message}`)
        }
    }

    return res.status(200).json({
        profile: data,
        billing
    })

})
// Unknown URLs answer 404 before authentication (not 401).
app.use(rejectUnknownRoutes(
    [billingRoutes, accountRoutes, legalRoutes, barbershopRoutes, serviceRoutes, schedulingRoutes, customerRoutes, financeRoutes, productRoutes, dashboardRoutes, notificationRoutes],
    ['admin']
))
app.use(authMiddleware, billingRoutes)
// Export and account deletion stay reachable for a blocked owner (LGPD, art. 18).
app.use(authMiddleware, accountRoutes)
app.use(authMiddleware, legalRoutes)
app.use(authMiddleware, barbershopRoutes)

// Mounted on /admin only, and before the subscription-gated routers (they are
// mounted without a path, so they would answer 402 to an admin whose own
// barbershop is blocked). Unknown routes must still answer 404.
app.use('/admin', authMiddleware, adminAuthMiddleware, adminRoutes)

// Everything below requires an active (or exempt) subscription.
app.use(authMiddleware, requireSubscription, serviceRoutes)
app.use(authMiddleware, requireSubscription, schedulingRoutes)
app.use(authMiddleware, requireSubscription, customerRoutes)
app.use(authMiddleware, requireSubscription, financeRoutes)
app.use(authMiddleware, requireSubscription, productRoutes)
app.use(authMiddleware, requireSubscription, dashboardRoutes)
app.use(authMiddleware, requireSubscription, notificationRoutes)

app.use((req, res) => {
    return res.status(404).json({ error: 'Rota não encontrada.', code: 'NOT_FOUND' })
})

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)

    if (error?.type === 'entity.parse.failed' || (error instanceof SyntaxError && error.status === 400 && 'body' in error)) {
        return res.status(400).json({ error: 'JSON inválido.', code: 'INVALID_JSON' })
    }
    if (error?.message === 'CORS_ORIGIN_NOT_ALLOWED') {
        return res.status(403).json({ error: 'Origem não permitida.', code: 'CORS_ORIGIN_NOT_ALLOWED' })
    }

    console.error('[app] unhandled error', error?.code ?? '', error?.message ?? '')
    return res.status(500).json({ error: 'Erro interno do servidor.', code: 'INTERNAL_ERROR' })
})

export default app
