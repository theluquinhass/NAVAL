import { createUserClient } from '../config/supabase.js'
import { getBarbershopIdForUser } from './barbershopService.js'

const MAX_NEW_BOOKINGS = 20

export async function getNotificationSettings(token, userId) {
    const { data, error } = await createUserClient(token)
        .from('barbershops')
        .select('notify_booking_email, notify_booking_sound')
        .eq('user_id', userId)
        .maybeSingle()
    if (error) throw new Error('NOTIFICATION_SETTINGS_FAILED', { cause: error })
    if (!data) throw new Error('BARBERSHOP_NOT_FOUND')
    return { email: data.notify_booking_email, sound: data.notify_booking_sound }
}

export async function updateNotificationSettings(token, userId, settings) {
    const { data, error } = await createUserClient(token)
        .from('barbershops')
        .update({ notify_booking_email: settings.email, notify_booking_sound: settings.sound })
        .eq('user_id', userId)
        .select('notify_booking_email, notify_booking_sound')
        .maybeSingle()
    if (error) throw new Error('NOTIFICATION_SETTINGS_FAILED', { cause: error })
    if (!data) throw new Error('BARBERSHOP_NOT_FOUND')
    return { email: data.notify_booking_email, sound: data.notify_booking_sound }
}

/**
 * Bookings made through the public link with created_at in (from, to], oldest
 * first, at most MAX_NEW_BOOKINGS. `hasMore` says the page was cut: the caller
 * continues from the last returned createdAt instead of `to`.
 */
export async function listNewPublicBookings(token, userId, from, to) {
    const profileId = await getBarbershopIdForUser(token, userId)
    const { data, error } = await createUserClient(token)
        .from('appointments')
        .select('id, customer_name, starts_at, created_at, service:services(name)')
        .eq('profile_id', profileId)
        .eq('source', 'public')
        .gt('created_at', from)
        .lte('created_at', to)
        .order('created_at')
        .limit(MAX_NEW_BOOKINGS + 1)
    if (error) throw new Error('NOTIFICATIONS_READ_FAILED', { cause: error })
    const rows = data ?? []
    const bookings = rows.slice(0, MAX_NEW_BOOKINGS).map((row) => ({
        id: row.id,
        customerName: row.customer_name,
        serviceName: row.service?.name ?? null,
        startsAt: row.starts_at,
        createdAt: row.created_at
    }))
    return { bookings, hasMore: rows.length > MAX_NEW_BOOKINGS }
}
