import { createUserClient } from '../config/supabase.js'

// Short per-user cache so the subscription gate does not add a database round
// trip to every request. Cleared on checkout, cancel and webhook events.
const ACCESS_CACHE_TTL_MS = 30_000
const MAX_ENTRIES = 500
const cache = new Map()

export async function getOwnerBillingRow(supabase) {
    const { data, error } = await supabase.rpc('billing_owner_status')
    if (error) throw new Error('BILLING_STATUS_FAILED', { cause: error })
    return data?.[0] ?? null
}

/** { status, hasAccess, currentPeriodEnd } for the owner, or null when they have no barbershop yet. */
export async function getBillingAccess(token, userId) {
    const entry = cache.get(userId)
    if (entry && entry.expiresAt > Date.now()) return entry.access

    const row = await getOwnerBillingRow(createUserClient(token))
    const access = row
        ? { status: row.status, hasAccess: row.has_access, currentPeriodEnd: row.current_period_end ?? null }
        : null
    cache.delete(userId)
    cache.set(userId, { access, expiresAt: Date.now() + ACCESS_CACHE_TTL_MS })
    while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value)
    return access
}

/** Clears one owner's entry, or every entry when called without a user. */
export function clearBillingAccessCache(userId) {
    if (userId) cache.delete(userId)
    else cache.clear()
}
