import { performance } from 'node:perf_hooks'
import { supabase } from '../config/supabase.js'
import { cacheUser, getCachedUser, getTokenExpiryMs } from './authCache.js'
import { addServerTiming } from './timing.js'

// Private symbol: no other middleware can fake an authenticated request by
// setting a plain `authResolved` property. The flag only means this middleware
// has already handled the request (it is mounted for several route groups).
const AUTH_RESOLVED = Symbol('authResolved')

export const UNAUTHORIZED = { error: 'Faça login para continuar.', code: 'UNAUTHORIZED' }
export const SESSION_EXPIRED = { error: 'Sua sessão expirou. Entre novamente.', code: 'SESSION_EXPIRED' }
export const AUTH_UNAVAILABLE = { error: 'Não foi possível validar o login agora. Tente novamente.', code: 'AUTH_UNAVAILABLE' }

/**
 * True when getUser failed because Supabase Auth could not answer (network
 * error, timeout, 5xx), not because the token is invalid. Answering 401 there
 * would make the frontend sign the user out during a brief Auth outage.
 */
export function isAuthOutage(error) {
    if (!error) return false
    if (error.name === 'AuthRetryableFetchError') return true
    return typeof error.status === 'number' && (error.status === 0 || error.status >= 500)
}

const authMiddleware = async (req, res, next) => {
    if (req[AUTH_RESOLVED]) return next()
    req[AUTH_RESOLVED] = true

    const token = req.headers.authorization

    if (!token || !token.startsWith('Bearer '))
        return res.status(401).json(UNAUTHORIZED)

    const jwt = token.split(' ')[1]
    const started = performance.now()

    const jwtExpiry = getTokenExpiryMs(jwt)
    if (jwtExpiry !== null && jwtExpiry <= Date.now() + 1_000) {
        addServerTiming(res, 'auth', performance.now() - started)
        return res.status(401).json(SESSION_EXPIRED)
    }

    try {
        let user = getCachedUser(jwt)
        if (!user) {
            const { data, error } = await supabase.auth.getUser(jwt)
            if (error) {
                addServerTiming(res, 'auth', performance.now() - started)
                if (isAuthOutage(error)) {
                    console.error('[auth] Supabase Auth indisponível', error.name, error.status ?? '', error.message)
                    return res.status(503).json(AUTH_UNAVAILABLE)
                }
                return res.status(401).json(SESSION_EXPIRED)
            }
            user = { id: data.user.id, email: data.user.email ?? null }
            cacheUser(jwt, user)
        }

        addServerTiming(res, 'auth', performance.now() - started)
        req.user = user
        req.accessToken = jwt
        next()
    } catch (error) {
        addServerTiming(res, 'auth', performance.now() - started)
        console.error('[auth] falha ao validar o token', error.message)
        return res.status(503).json(AUTH_UNAVAILABLE)
    }
}
export default authMiddleware
