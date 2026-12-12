import { isAllowedPushEndpoint } from '../config/push.js'

const BASE64URL_P256DH = /^[A-Za-z0-9_-]{80,100}={0,2}$/
const BASE64URL_AUTH = /^[A-Za-z0-9_-]{16,30}={0,2}$/
const INVALID = 'Inscrição de notificação inválida. Ative de novo neste aparelho.'

/**
 * Body sent by the browser (PushSubscription.toJSON()):
 * { endpoint, keys: { p256dh, auth } } -> { subscription } or { error }.
 */
export function validatePushSubscription(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: INVALID }
    const { endpoint, keys } = body
    if (!isAllowedPushEndpoint(endpoint)) return { error: INVALID }
    if (!keys || typeof keys !== 'object') return { error: INVALID }
    if (typeof keys.p256dh !== 'string' || !BASE64URL_P256DH.test(keys.p256dh)) return { error: INVALID }
    if (typeof keys.auth !== 'string' || !BASE64URL_AUTH.test(keys.auth)) return { error: INVALID }
    return { subscription: { endpoint, p256dh: keys.p256dh, auth: keys.auth } }
}

/** { endpoint } or { error } (body of unsubscribe / test). */
export function validatePushEndpoint(body) {
    const endpoint = body?.endpoint
    if (!isAllowedPushEndpoint(endpoint)) return { error: INVALID }
    return { endpoint }
}
