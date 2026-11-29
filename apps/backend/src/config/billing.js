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
