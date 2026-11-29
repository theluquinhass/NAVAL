import { createUserClient } from '../config/supabase.js'
import { getBarbershopIdForAuthenticatedUser } from './barbershopService.js'

const APPOINTMENT_COLUMNS = 'id, customer_name, customer_phone, starts_at, ends_at, status, service:services(id, name, price, duration)'

// Marks a started appointment as no-show ("faltou") or restores it.
// Restoring can collide with a newer booking in the same slot (23P01).
export async function updateAppointmentStatus(token, userId, appointmentId, status, now = new Date()) {
    const supabase = createUserClient(token)
    const profileId = await getBarbershopIdForAuthenticatedUser(supabase, userId)

    const { data: appointment, error: readError } = await supabase
        .from('appointments')
        .select(APPOINTMENT_COLUMNS)
        .eq('id', appointmentId)
        .eq('profile_id', profileId)
        .maybeSingle()

    if (readError) throw new Error('APPOINTMENT_STATUS_FAILED', { cause: readError })
    if (!appointment) throw new Error('APPOINTMENT_NOT_FOUND')
    if (appointment.status === 'cancelled') throw new Error('APPOINTMENT_CANCELLED')
    if (new Date(appointment.starts_at).getTime() > now.getTime()) throw new Error('APPOINTMENT_NOT_STARTED')
    if (appointment.status === status) return appointment

    const { data, error } = await supabase
        .from('appointments')
        .update({ status })
        .eq('id', appointmentId)
        .eq('profile_id', profileId)
        .select(APPOINTMENT_COLUMNS)
        .maybeSingle()

    if (error?.code === '23P01') throw new Error('SLOT_TAKEN', { cause: error })
    if (error) throw new Error('APPOINTMENT_STATUS_FAILED', { cause: error })
    if (!data) throw new Error('APPOINTMENT_NOT_FOUND')
    return data
}
