import 'dotenv/config'

// Web Push (VAPID) settings. The private key lives only in apps/backend/.env.
// Generate a pair with: npx web-push generate-vapid-keys
// Without them push notifications stay off; everything else works.

/** { publicKey, privateKey, subject } or null when push is not configured. */
export function getPushConfig(env = process.env) {
    const publicKey = (env.VAPID_PUBLIC_KEY || '').trim()
    const privateKey = (env.VAPID_PRIVATE_KEY || '').trim()
    const subject = (env.VAPID_SUBJECT || '').trim()
    if (!publicKey || !privateKey || !/^(mailto:|https:\/\/)/.test(subject)) return null
    return { publicKey, privateKey, subject }
}

// The server POSTs to the endpoint a browser hands over, so only the push
// services of Google, Mozilla, Apple and Microsoft are accepted (no requests to
// arbitrary or internal addresses). Same rule as the database check
// (migration 202612110001).
const PUSH_SERVICE_HOST = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/

export function isAllowedPushEndpoint(endpoint) {
    if (typeof endpoint !== 'string' || endpoint.length > 1000) return false
    let url
    try {
        url = new URL(endpoint)
    } catch {
        return false
    }
    // Canonical form only: the database check reads the raw string, so an
    // upper-case host or ':443' would pass here and fail there.
    return url.href === endpoint && url.protocol === 'https:' && !url.port && !url.username && !url.password
        && PUSH_SERVICE_HOST.test(url.hostname)
}
