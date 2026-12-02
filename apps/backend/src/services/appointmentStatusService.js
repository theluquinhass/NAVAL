import { createUserClient } from '../config/supabase.js'
import { getBarbershopIdForAuthenticatedUser } from './barbershopService.js'
import { sumCents, toCents } from './money.js'

const APPOINTMENT_COLUMNS = 'id, customer_name, customer_phone, starts_at, ends_at, status, service:services(id, name, price, duration)'

function hasStarted(appointment, now) {
    return new Date(appointment.starts_at).getTime() <= now.getTime()
}

// Allowed owner transitions (see .claude/prds/cancelar-agendamento.prd.md):
// - cancel / undo cancel: only before the appointment starts;
// - no-show / undo no-show: only after it starts;
// - a cancelled appointment can never become a no-show.
// Returns the error code for a forbidden transition, or null.
export function statusTransitionError(appointment, status, now) {
    const started = hasStarted(appointment, now)
    if (status === 'no_show') {
        if (appointment.status === 'cancelled') return 'APPOINTMENT_CANCELLED'
        return started ? null : 'APPOINTMENT_NOT_STARTED'
    }
    if (status === 'cancelled' || appointment.status === 'cancelled') {
        return started ? 'APPOINTMENT_ALREADY_STARTED' : null
    }
    // no_show -> confirmed (undo no-show)
    return started ? null : 'APPOINTMENT_NOT_STARTED'
}

// Net amount still paid for the appointment (payments minus refunds), in cents.
async function netPaidCents(supabase, profileId, appointmentId) {
    const { data, error } = await supabase
        .from('payments')
        .select('amount, refunds:payment_refunds(amount)')
        .eq('appointment_id', appointmentId)
        .eq('profile_id', profileId)

    if (error) throw new Error('APPOINTMENT_STATUS_FAILED', { cause: error })
    return (data ?? []).reduce(
        (total, payment) => total + toCents(payment.amount) - sumCents(payment.refunds ?? [], 'amount'),
        0
    )
}

// Cancels/restores an upcoming appointment or marks a started one as no-show.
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
    if (appointment.status === status) return appointment

    const transitionError = statusTransitionError(appointment, status, now)
    if (transitionError) throw new Error(transitionError)

    if (status === 'cancelled' && await netPaidCents(supabase, profileId, appointmentId) > 0) {
        throw new Error('APPOINTMENT_HAS_PAYMENT')
    }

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
