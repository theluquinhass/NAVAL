import { test } from 'node:test'
import assert from 'node:assert/strict'
import { missingBillingConfig } from '../src/config/billing.js'

test('lists the billing settings that are missing so the server can warn at startup', () => {
    assert.deepEqual(missingBillingConfig({}), ['ASAAS_API_KEY', 'ASAAS_WEBHOOK_TOKEN', 'SUPABASE_SERVICE_ROLE_KEY', 'API_PUBLIC_URL'])
    assert.deepEqual(missingBillingConfig({
        ASAAS_API_KEY: 'k', ASAAS_WEBHOOK_TOKEN: 't', SUPABASE_SERVICE_ROLE_KEY: 's', API_PUBLIC_URL: 'http://not-https.test'
    }), ['API_PUBLIC_URL'])
    assert.deepEqual(missingBillingConfig({
        ASAAS_API_KEY: 'k', ASAAS_WEBHOOK_TOKEN: 't', SUPABASE_SERVICE_ROLE_KEY: 's', API_PUBLIC_URL: 'https://app.naval.test/api'
    }), [])
})

test('warns when production keys point at the Asaas sandbox', () => {
    const env = { NODE_ENV: 'production', ASAAS_API_KEY: 'k', ASAAS_WEBHOOK_TOKEN: 't', SUPABASE_SERVICE_ROLE_KEY: 's', API_PUBLIC_URL: 'https://x.test/api' }
    assert.deepEqual(missingBillingConfig(env), ['ASAAS_BASE_URL'])
    assert.deepEqual(missingBillingConfig({ ...env, ASAAS_BASE_URL: 'https://api.asaas.com/v3' }), [])
})
