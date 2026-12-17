import { createPublicClient, createUserClient } from '../config/supabase.js'
import { getBarbershopIdForAuthenticatedUser, getBarbershopIdForUser } from './barbershopService.js'
import { addDaysToDateKey, fortalezaDateKey, isWithinWorkingHours, weekdayIndexForDate } from './workingHoursRules.js'
import { DEFAULT_PAGINATION } from '../validation/shared.js'
import { unpaidAppointments } from './paymentBalance.js'
import { notifyNewPublicBooking } from './bookingNotifier.js'
import { getPublicBookingPage } from './bookingPageService.js'

const HOURS_TABLE = 'barbershop_working_hours'
const APPOINTMENTS_TABLE = 'appointments'
// Longest gap between two offered start times. A 40-min service starts at
// 09:00, 09:30, 10:00 instead of 09:00, 09:40, 10:20; shorter services keep
// their own duration as the step so the agenda stays packed.
const MAX_SLOT_STEP_MINUTES = 30

function localDateTimeToIso(date, time) {
    return new Date(`${date}T${time}-03:00`).toISOString()
}

function dateDayOfWeek(date) {
    return new Date(`${date}T12:00:00-03:00`).getUTCDay()
}

async function getFutureConfirmedAppointments(supabase, profileId) {
    const pageSize = 500
    const appointments = []
    const now = new Date().toISOString()
    let offset = 0

    while (true) {
        const { data, error } = await supabase
            .from(APPOINTMENTS_TABLE)
            .select('id, customer_name, starts_at, ends_at')
            .eq('profile_id', profileId)
            .eq('status', 'confirmed')
            .gte('ends_at', now)
            .order('starts_at')
            .range(offset, offset + pageSize - 1)

        if (error) throw new Error('WORKING_HOURS_CONFLICT_CHECK_FAILED', { cause: error })
        appointments.push(...(data ?? []))
        if ((data ?? []).length < pageSize) break
        offset += pageSize
    }

    return appointments
}

export async function getWorkingHours(token, userId) {
    const profileId = await getBarbershopIdForUser(token, userId)
    const { data, error } = await createUserClient(token)
        .from(HOURS_TABLE)
        .select('id, day_of_week, period_index, opens_at, closes_at')
        .eq('profile_id', profileId)
        .order('day_of_week')
        .order('period_index')

    if (error) throw new Error('WORKING_HOURS_READ_FAILED', { cause: error })
    return data
}

export async function saveWorkingHours(token, userId, rows, { confirmConflicts = false } = {}) {
    const profileId = await getBarbershopIdForUser(token, userId)
    const supabase = createUserClient(token)
    const appointments = await getFutureConfirmedAppointments(supabase, profileId)
    const conflicts = appointments.filter((appointment) => {
        const weekday = weekdayIndexForDate(appointment.starts_at)
        const dayPeriods = rows.filter((row) => row.day_of_week === weekday)
        return !isWithinWorkingHours(appointment.starts_at, appointment.ends_at, dayPeriods)
    })

    if (conflicts.length > 0 && !confirmConflicts) {
        const error = new Error('WORKING_HOURS_CONFLICTS')
        error.conflicts = conflicts.slice(0, 25)
        error.totalConflicts = conflicts.length
        throw error
    }

    // A função do banco substitui toda a semana em uma única transação.
    const { data, error } = await supabase.rpc('replace_barbershop_working_hours', {
        p_profile_id: profileId,
        p_working_hours: rows
    })
    if (error) throw new Error('WORKING_HOURS_SAVE_FAILED', { cause: error })
    return data ?? []
}

async function getPublicBarbershop(slug) {
    const { data, error } = await createPublicClient().rpc('get_public_barbershop', { p_slug: slug })
    if (error) throw new Error('PUBLIC_BARBERSHOP_LOOKUP_FAILED', { cause: error })
    if (!data?.length) throw new Error('BARBERSHOP_NOT_FOUND')
    return data[0]
}

/** Name, slug and cover photo of a barbershop's public page (for link previews). */
export async function getPublicBarbershopSummary(slug) {
    const [barbershop, page] = await Promise.all([getPublicBarbershop(slug), getPublicBookingPage(slug)])
    return { name: barbershop.name, slug: barbershop.slug ?? slug, coverPath: page?.coverPath ?? null }
}

export async function getPublicBookingData(slug, date, serviceId) {
    const supabase = createPublicClient()
    const barbershop = await getPublicBarbershop(slug)
    // A blocked barbershop (no active subscription) shows a message and nothing else.
    if (barbershop.booking_enabled === false) return { barbershop, bookingEnabled: false, services: [], slots: [] }
    const [{ data: services, error: servicesError }, { data: hours, error: hoursError }, page] = await Promise.all([
        supabase.from('services').select('id, name, description, price, duration').eq('profile_id', barbershop.id).order('name'),
        supabase.from(HOURS_TABLE)
            .select('day_of_week, opens_at, closes_at')
            .eq('profile_id', barbershop.id)
            .order('period_index'),
        getPublicBookingPage(slug)
    ])
    if (servicesError || hoursError) throw new Error('PUBLIC_BOOKING_DATA_FAILED', { cause: servicesError || hoursError })

    const service = services.find((item) => item.id === serviceId)
    const periodsForDay = hours.filter((item) => item.day_of_week === dateDayOfWeek(date))
    if (!service || periodsForDay.length === 0) return { barbershop, bookingEnabled: true, page, services, slots: [] }

    const { data: busyTimes, error: busyError } = await supabase.rpc('get_public_busy_times', {
        p_slug: slug,
        p_date: date
    })
    if (busyError) throw new Error('PUBLIC_AVAILABILITY_FAILED', { cause: busyError })

    const slots = new Set()
    const durationMs = service.duration * 60_000
    const stepMs = Math.min(service.duration, MAX_SLOT_STEP_MINUTES) * 60_000
    for (const period of periodsForDay) {
        const opening = localDateTimeToIso(date, period.opens_at.slice(0, 5))
        const closing = localDateTimeToIso(date, period.closes_at.slice(0, 5))
        for (let start = new Date(opening).getTime(); start + durationMs <= new Date(closing).getTime(); start += stepMs) {
            const end = start + durationMs
            if (start <= Date.now()) continue
            if ((busyTimes ?? []).some((busy) => start < new Date(busy.ends_at).getTime() && end > new Date(busy.starts_at).getTime())) continue
            slots.add(new Date(start).toISOString())
        }
    }
    return { barbershop, bookingEnabled: true, page, services, slots: [...slots].sort() }
}

const MAX_PUBLIC_BOOKING_DAYS = 90

export async function createPublicAppointment(slug, payload) {
    const supabase = createPublicClient()
    const barbershop = await getPublicBarbershop(slug)
    if (barbershop.booking_enabled === false) throw new Error('BOOKING_DISABLED')
    const { data: service, error: serviceError } = await supabase
        .from('services')
        .select('id, name, duration')
        .eq('id', payload.serviceId)
        .eq('profile_id', barbershop.id)
        .maybeSingle()
    if (serviceError) throw new Error('SERVICE_LOOKUP_FAILED', { cause: serviceError })
    if (!service) throw new Error('SERVICE_NOT_FOUND')

    const startsAt = new Date(payload.startsAt)
    if (startsAt.getTime() <= Date.now()) throw new Error('SLOT_UNAVAILABLE')
    // Same horizon as the database guard (202612050001) and the availability
    // lookup: whole Fortaleza calendar days, so the 90th day is bookable all day.
    const lastBookableDay = addDaysToDateKey(fortalezaDateKey(new Date()), MAX_PUBLIC_BOOKING_DAYS)
    if (fortalezaDateKey(startsAt) > lastBookableDay) throw new Error('BOOKING_TOO_FAR')
    const endsAt = new Date(startsAt.getTime() + service.duration * 60_000)
    const { data: periods, error: hoursError } = await supabase
        .from(HOURS_TABLE)
        .select('opens_at, closes_at')
        .eq('profile_id', barbershop.id)
        .eq('day_of_week', weekdayIndexForDate(startsAt))
        .order('period_index')
    if (hoursError) throw new Error('WORKING_HOURS_READ_FAILED', { cause: hoursError })
    if (!isWithinWorkingHours(startsAt, endsAt, periods)) throw new Error('SLOT_UNAVAILABLE')

    const { error } = await supabase.from(APPOINTMENTS_TABLE).insert({
        profile_id: barbershop.id,
        service_id: service.id,
        customer_name: payload.customerName.trim(),
        customer_phone: payload.customerPhone.trim(),
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        status: 'confirmed'
    })
    // PT409 = schedule block (202612140001); the customer just sees a taken slot.
    if (error?.code === '23P01' || error?.code === 'PT409') throw new Error('SLOT_TAKEN')
    if (error) throw new Error('APPOINTMENT_CREATE_FAILED', { cause: error })
    // Background e-mail to the owner; never delays or fails the booking.
    void notifyNewPublicBooking({
        barbershopId: barbershop.id,
        customerName: payload.customerName.trim(),
        customerPhone: payload.customerPhone.trim(),
        serviceName: service.name,
        startsAt: startsAt.toISOString()
    })
    return { starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(), status: 'confirmed' }
}

export async function createPrivateAppointment(supabase, userId, payload) {
    const profileId = await getBarbershopIdForAuthenticatedUser(supabase, userId)
    const { data: service, error: serviceError } = await supabase
        .from('services')
        .select('id, duration')
        .eq('id', payload.serviceId)
        .eq('profile_id', profileId)
        .maybeSingle()

    if (serviceError) throw new Error('SERVICE_LOOKUP_FAILED', { cause: serviceError })
    if (!service) throw new Error('SERVICE_NOT_FOUND')

    const startsAt = new Date(payload.startsAt)
    if (startsAt.getTime() <= Date.now()) throw new Error('SLOT_UNAVAILABLE')
    const endsAt = new Date(startsAt.getTime() + service.duration * 60_000)
    const { data: periods, error: hoursError } = await supabase
        .from(HOURS_TABLE)
        .select('opens_at, closes_at')
        .eq('profile_id', profileId)
        .eq('day_of_week', weekdayIndexForDate(startsAt))
        .order('period_index')
    if (hoursError) throw new Error('WORKING_HOURS_READ_FAILED', { cause: hoursError })
    if (!isWithinWorkingHours(startsAt, endsAt, periods)) throw new Error('SLOT_UNAVAILABLE')

    const appointment = {
        profile_id: profileId,
        service_id: service.id,
        customer_name: payload.customerName,
        customer_phone: payload.customerPhone,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        status: 'confirmed'
    }

    const { data, error } = await supabase
        .from(APPOINTMENTS_TABLE)
        .insert(appointment)
        .select('id, profile_id, service_id, customer_name, customer_phone, starts_at, ends_at, status, created_at')
        .single()

    if (error?.code === '23P01') throw new Error('SLOT_TAKEN', { cause: error })
    if (error?.code === 'PT409') throw new Error('SLOT_BLOCKED', { cause: error })
    if (error) throw new Error('APPOINTMENT_CREATE_FAILED', { cause: error })
    return data
}

const APPOINTMENT_LIST_COLUMNS = 'id, customer_name, customer_phone, starts_at, ends_at, status, service:services(id, name, price, duration)'

const UNPAID_BATCH_SIZE = 500
// Safety cap for one period (10,000 confirmed appointments).
const UNPAID_MAX_BATCHES = 20

// Confirmed appointments of the period with no net payment, most recent first.
// The payment filter runs in JS, so the whole period is read in batches before
// paginating; otherwise appointments past the first page would never show.
async function listUnpaidAppointments(token, profileId, from, to) {
    const columns = `${APPOINTMENT_LIST_COLUMNS}, payments(amount, refunds:payment_refunds(amount))`
    const unpaid = []
    for (let batch = 0; batch < UNPAID_MAX_BATCHES; batch += 1) {
        const offset = batch * UNPAID_BATCH_SIZE
        const { data, error } = await createUserClient(token)
            .from(APPOINTMENTS_TABLE)
            .select(columns)
            .eq('profile_id', profileId)
            .eq('status', 'confirmed')
            .gte('starts_at', from)
            .lt('starts_at', to)
            .order('starts_at', { ascending: false })
            .range(offset, offset + UNPAID_BATCH_SIZE - 1)
        if (error) throw new Error('APPOINTMENTS_READ_FAILED', { cause: error })
        unpaid.push(...unpaidAppointments(data))
        if ((data ?? []).length < UNPAID_BATCH_SIZE) break
    }
    return unpaid
}

/**
 * Appointments in [from, to). options.unpaid: only confirmed ones with no net
 * payment yet, most recent first (Finance > "Registrar pagamento").
 */
export async function listAppointments(token, userId, from, to, pagination = DEFAULT_PAGINATION, options = {}) {
    const profileId = await getBarbershopIdForUser(token, userId)
    if (options.unpaid) {
        const unpaid = await listUnpaidAppointments(token, profileId, from, to)
        const rows = unpaid.slice(pagination.offset, pagination.offset + pagination.limit)
        return options.withCount ? { rows, count: unpaid.length } : rows
    }
    const { data, error, count } = await createUserClient(token)
        .from(APPOINTMENTS_TABLE)
        .select(APPOINTMENT_LIST_COLUMNS, { count: 'exact' })
        .eq('profile_id', profileId)
        .gte('starts_at', from)
        .lt('starts_at', to)
        .order('starts_at')
        .range(pagination.offset, pagination.offset + pagination.limit - 1)
    if (error) throw new Error('APPOINTMENTS_READ_FAILED', { cause: error })
    const rows = data ?? []
    return options.withCount ? { rows, count } : rows
}
