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

/** First CORS_ORIGIN entry: the address owners use to open the app. */
export function getAppOrigin() {
    const first = (process.env.CORS_ORIGIN || '').split(',').map((origin) => origin.trim()).find(Boolean)
    return first && first !== '*' ? first.replace(/\/+$/, '') : 'http://localhost:5173'
}
