import { getAdminClient } from '../config/supabaseAdmin.js'

// Third documented service_role exception (AGENTS.md). The public booking runs
// as anon and must not read the owner's data, so the "new booking" e-mail
// reads here, read-only, only: the owner's e-mail, the barbershop name and
// the notify_booking_email preference. Never writes.

/** { email, enabled, barbershopName } for a barbershop, or null if unknown. */
export async function getBookingEmailTarget(barbershopId) {
    const client = getAdminClient()
    const { data: shop, error } = await client
        .from('barbershops')
        .select('name, user_id, notify_booking_email')
        .eq('id', barbershopId)
        .maybeSingle()
    if (error) throw new Error('NOTIFICATION_READ_FAILED', { cause: error })
    if (!shop) return null

    const { data, error: userError } = await client.auth.admin.getUserById(shop.user_id)
    if (userError) throw new Error('NOTIFICATION_READ_FAILED', { cause: userError })
    const email = data?.user?.email
    if (!email) return null
    return { email, enabled: shop.notify_booking_email !== false, barbershopName: shop.name }
}
