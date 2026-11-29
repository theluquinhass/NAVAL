import { createClient } from '@supabase/supabase-js'
import 'dotenv/config'

// SECURITY: the service_role key bypasses RLS for every tenant. It is the one
// documented exception in AGENTS.md and may ONLY be imported by
// services/billingStore.js, which writes billing tables and nothing else.
let adminClient = null

export function getAdminClient() {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!key) throw new Error('BILLING_NOT_CONFIGURED')
    if (!adminClient) {
        adminClient = createClient(process.env.SUPABASE_URL, key, {
            auth: { persistSession: false, autoRefreshToken: false }
        })
    }
    return adminClient
}
