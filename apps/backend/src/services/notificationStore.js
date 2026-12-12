import { getAdminClient } from '../config/supabaseAdmin.js'

// Third documented service_role exception (AGENTS.md). The public booking runs
// as anon and the trial reminder runs without a user, so the "new booking" and
// "trial ending" notices read here only: the owner's e-mail, the barbershop
// name, the notify_booking_email preference and the owner's push devices. The
// only write is removing push devices the push service reported as gone.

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

/** { email, barbershopName } of the owner, for billing notices (no opt-out). */
export async function getOwnerContact(barbershopId) {
    const target = await getBookingEmailTarget(barbershopId)
    return target ? { email: target.email, barbershopName: target.barbershopName } : null
}

/** Push devices of a barbershop: [{ endpoint, p256dh, auth }]. */
export async function listPushDevices(barbershopId) {
    const { data, error } = await getAdminClient()
        .from('push_subscriptions')
        .select('endpoint, p256dh, auth_secret')
        .eq('profile_id', barbershopId)
        .order('created_at', { ascending: false })
        .limit(10)
    if (error) throw new Error('NOTIFICATION_READ_FAILED', { cause: error })
    return (data ?? []).map((row) => ({ endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth_secret }))
}

/** Removes devices the push service answered 404/410 for (unsubscribed). */
export async function removePushDevices(endpoints) {
    if (!endpoints.length) return
    const { error } = await getAdminClient().from('push_subscriptions').delete().in('endpoint', endpoints)
    if (error) throw new Error('NOTIFICATION_WRITE_FAILED', { cause: error })
}
