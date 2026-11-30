import 'dotenv/config'

// Asaas settings. Secrets live only in apps/backend/.env (never VITE_*).
const SANDBOX_URL = 'https://api-sandbox.asaas.com/v3'

export function getAsaasConfig() {
    return {
        apiKey: process.env.ASAAS_API_KEY || '',
        baseUrl: (process.env.ASAAS_BASE_URL || SANDBOX_URL).replace(/\/+$/, ''),
        webhookToken: process.env.ASAAS_WEBHOOK_TOKEN || ''
    }
}

export function isBillingConfigured(config = getAsaasConfig()) {
    return Boolean(config.apiKey && process.env.SUPABASE_SERVICE_ROLE_KEY)
}

/**
 * Where the Asaas Checkout sends the owner back. Asaas only accepts public
 * https URLs, so it points at this API (the same public address the webhook
 * uses), which redirects to the app. null when API_PUBLIC_URL is not https.
 */
export function getCheckoutReturnUrl() {
    const base = (process.env.API_PUBLIC_URL || '').trim().replace(/\/+$/, '')
    return /^https:\/\/[^\s/]+/.test(base) ? `${base}/billing/return` : null
}

/**
 * Billing settings missing or wrong for this environment. The API still
 * starts without them (billing answers 503), so the server logs a warning:
 * without them new barbershops can never pay and stay blocked.
 * @param {Record<string, string|undefined>} env
 * @returns {string[]} variable names to fix
 */
export function missingBillingConfig(env = process.env) {
    const missing = ['ASAAS_API_KEY', 'ASAAS_WEBHOOK_TOKEN', 'SUPABASE_SERVICE_ROLE_KEY'].filter((name) => !env[name])
    if (!/^https:\/\/[^\s/]+/.test((env.API_PUBLIC_URL || '').trim())) missing.push('API_PUBLIC_URL')
    const sandbox = !env.ASAAS_BASE_URL || env.ASAAS_BASE_URL.includes('sandbox')
    if (env.NODE_ENV === 'production' && sandbox) missing.push('ASAAS_BASE_URL')
    return missing
}

/** First CORS_ORIGIN entry: the address owners use to open the app. */
export function getAppOrigin() {
    const first = (process.env.CORS_ORIGIN || '').split(',').map((origin) => origin.trim()).find(Boolean)
    return first && first !== '*' ? first.replace(/\/+$/, '') : 'http://localhost:5173'
}
