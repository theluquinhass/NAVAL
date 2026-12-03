import { createUserClient } from '../config/supabase.js'
import { getBarbershopIdForAuthenticatedUser } from './barbershopService.js'
import { DEFAULT_PAGINATION } from '../validation/shared.js'
import { DEFAULT_REMINDER_TEMPLATE, REMINDER_OPT_OUT_NOTICE } from '../validation/returnReminderValidation.js'

const STATUS_FUNCTION = 'customer_return_statuses'
const REMINDERS_TABLE = 'customer_reminders'
const REMINDER_COLUMNS = 'id, customerId:customer_id, sentBy:sent_by, channel, message, createdAt:created_at'
const SETTINGS_COLUMNS = 'returnIntervalDays:return_interval_days, reminderTemplate:reminder_template'

// wa.me needs the international number: 55 + the 10/11 normalized BR digits.
function whatsappInfo(phoneNormalized) {
    if (!phoneNormalized) return { whatsappNumber: null, phoneKind: 'invalid' }
    return {
        whatsappNumber: `55${phoneNormalized}`,
        phoneKind: phoneNormalized.length === 10 ? 'landline' : 'mobile'
    }
}

export function toReturnInfo(row) {
    return {
        returnStatus: row.return_status,
        lastVisitAt: row.last_visit_at,
        lastVisitService: row.last_visit_service,
        nextAppointmentAt: row.next_appointment_at,
        daysSinceVisit: row.days_since_visit,
        lastReminderAt: row.last_reminder_at,
        returnIntervalDays: row.return_interval_days,
        remindersOptOut: row.reminders_opt_out,
        ...whatsappInfo(row.phone_normalized)
    }
}

function toCustomer(row) {
    return {
        id: row.id,
        name: row.name,
        phone: row.phone,
        created_at: row.created_at,
        updated_at: row.updated_at,
        ...toReturnInfo(row)
    }
}

async function callStatusFunction(supabase, args) {
    const { data, error } = await supabase.rpc(STATUS_FUNCTION, {
        p_search: args.search || null,
        p_only_due: args.onlyDue === true,
        p_customer_id: args.customerId ?? null,
        p_limit: args.limit,
        p_offset: args.offset
    })
    if (error) throw new Error('CUSTOMER_RETURN_STATUS_FAILED', { cause: error })
    return data ?? []
}

export async function listCustomersWithReturnStatus(token, userId, options = {}) {
    const supabase = createUserClient(token)
    // Fails fast with BARBERSHOP_NOT_FOUND when the owner has no profile yet.
    await getBarbershopIdForAuthenticatedUser(supabase, userId)
    const pagination = options.pagination ?? DEFAULT_PAGINATION
    const rows = await callStatusFunction(supabase, {
        search: options.search,
        onlyDue: options.returnStatus === 'due',
        limit: pagination.limit,
        offset: pagination.offset
    })

    // Window totals ride on every row; an empty page needs a count-only call.
    let totals = rows[0]
    if (!totals && pagination.offset > 0) {
        totals = (await callStatusFunction(supabase, {
            search: options.search,
            onlyDue: options.returnStatus === 'due',
            limit: 1,
            offset: 0
        }))[0]
    }

    return {
        rows: rows.map(toCustomer),
        total: Number(totals?.total_count ?? 0),
        dueCount: Number(totals?.due_count ?? 0)
    }
}

export async function getCustomerReturnInfo(token, userId, customerId) {
    const supabase = createUserClient(token)
    await getBarbershopIdForAuthenticatedUser(supabase, userId)
    const [row] = await callStatusFunction(supabase, { customerId, limit: 1, offset: 0 })
    if (!row) throw new Error('CUSTOMER_NOT_FOUND')
    return toReturnInfo(row)
}

export async function setCustomerOptOut(token, userId, customerId, remindersOptOut) {
    const supabase = createUserClient(token)
    const profileId = await getBarbershopIdForAuthenticatedUser(supabase, userId)
    const { data, error } = await supabase
        .from('customers')
        .update({ reminders_opt_out: remindersOptOut })
        .eq('id', customerId)
        .eq('profile_id', profileId)
        .select('id, remindersOptOut:reminders_opt_out, remindersOptOutAt:reminders_opt_out_at')
        .maybeSingle()

    if (error) throw new Error('CUSTOMER_OPT_OUT_FAILED', { cause: error })
    if (!data) throw new Error('CUSTOMER_NOT_FOUND')
    return data
}

// Records a reminder the owner confirmed sending. Replaying the same
// idempotency key returns the stored reminder instead of a duplicate.
export async function recordReminder(token, userId, customerId, payload) {
    const supabase = createUserClient(token)
    const profileId = await getBarbershopIdForAuthenticatedUser(supabase, userId)

    const { data: customer, error: customerError } = await supabase
        .from('customers')
        .select('id')
        .eq('id', customerId)
        .eq('profile_id', profileId)
        .maybeSingle()
    if (customerError) throw new Error('REMINDER_RECORD_FAILED', { cause: customerError })
    if (!customer) throw new Error('CUSTOMER_NOT_FOUND')

    const { data, error } = await supabase
        .from(REMINDERS_TABLE)
        .insert({
            profile_id: profileId,
            customer_id: customerId,
            sent_by: userId,
            channel: 'whatsapp',
            message: payload.message,
            idempotency_key: payload.idempotencyKey
        })
        .select(REMINDER_COLUMNS)
        .single()

    if (!error) return { reminder: data, replayed: false }
    if (error.code === '23503') throw new Error('CUSTOMER_NOT_FOUND', { cause: error })
    if (error.code !== '23505') throw new Error('REMINDER_RECORD_FAILED', { cause: error })

    const { data: existing, error: replayError } = await supabase
        .from(REMINDERS_TABLE)
        .select(REMINDER_COLUMNS)
        .eq('profile_id', profileId)
        .eq('idempotency_key', payload.idempotencyKey)
        .maybeSingle()
    if (replayError) throw new Error('REMINDER_RECORD_FAILED', { cause: replayError })
    if (!existing || existing.customerId !== customerId) throw new Error('REMINDER_KEY_CONFLICT', { cause: error })
    return { reminder: existing, replayed: true }
}

function withDefaultTemplate(settings) {
    return { ...settings, defaultTemplate: DEFAULT_REMINDER_TEMPLATE, optOutNotice: REMINDER_OPT_OUT_NOTICE }
}

export async function getReturnReminderSettings(token, userId) {
    const supabase = createUserClient(token)
    const { data, error } = await supabase
        .from('barbershops')
        .select(SETTINGS_COLUMNS)
        .eq('user_id', userId)
        .maybeSingle()

    if (error) throw new Error('RETURN_SETTINGS_READ_FAILED', { cause: error })
    if (!data) throw new Error('BARBERSHOP_NOT_FOUND')
    return withDefaultTemplate(data)
}

export async function updateReturnReminderSettings(token, userId, settings) {
    const supabase = createUserClient(token)
    const { data, error } = await supabase
        .from('barbershops')
        .update({
            return_interval_days: settings.returnIntervalDays,
            reminder_template: settings.reminderTemplate
        })
        .eq('user_id', userId)
        .select(SETTINGS_COLUMNS)
        .maybeSingle()

    if (error) throw new Error('RETURN_SETTINGS_UPDATE_FAILED', { cause: error })
    if (!data) throw new Error('BARBERSHOP_NOT_FOUND')
    return withDefaultTemplate(data)
}
