import { createClient } from '@supabase/supabase-js'
import 'dotenv/config'

// SECURITY: the service_role key bypasses RLS for every tenant. Only four
// modules may import this file, as documented in AGENTS.md:
//   - services/billingStore.js       — writes billing tables only
//   - services/adminStore.js         — reads barbershop/billing data for the admin panel
//   - services/notificationStore.js  — reads the owner's e-mail for new-booking notices
//   - services/referralStore.js      — referral links of the admin panel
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
