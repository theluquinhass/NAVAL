import { fortalezaToday, TIME_ZONE } from '../../../utils/dashboard.js'

// Screen rules for the return reminder ("aviso de retorno").
// The status itself is computed by the API; see docs/specs/aviso-de-retorno.md.

export const RESEND_AFTER_DAYS = 7

const DAY_MS = 24 * 60 * 60 * 1000

function calendarDaysBetween(fromDate, toDate) {
    return Math.round((Date.parse(`${toDate}T12:00:00Z`) - Date.parse(`${fromDate}T12:00:00Z`)) / DAY_MS)
}

export function daysSince(isoInstant, now = new Date()) {
    if (!isoInstant) return null
    return calendarDaysBetween(fortalezaToday(new Date(isoInstant)), fortalezaToday(now))
}

export function formatShortDate(isoInstant) {
    return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: TIME_ZONE })
        .format(new Date(isoInstant))
}

export function formatDayAndTime(isoInstant) {
    return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE
    }).format(new Date(isoInstant)).replace(',', ' às')
}

function pluralDays(days) {
    return days === 1 ? '1 dia' : `${days} dias`
}

// Badge shown in "Sua carteira"; other states have no badge.
export function returnBadge(customer, now = new Date()) {
    if (customer.returnStatus === 'due') {
        return { label: `Há ${pluralDays(customer.daysSinceVisit)}`, tone: 'brand' }
    }
    if (customer.returnStatus === 'notified') {
        const days = daysSince(customer.lastReminderAt, now)
        return { label: days === 0 ? 'Avisado hoje' : `Avisado há ${pluralDays(days)}`, tone: 'neutral' }
    }
    if (customer.returnStatus === 'scheduled' && customer.nextAppointmentAt) {
        return { label: `Agendado ${formatShortDate(customer.nextAppointmentAt)}`, tone: 'neutral' }
    }
    return null
}

export function lastVisitSummary(info) {
    if (!info?.lastVisitAt) return null
    const when = info.daysSinceVisit === 0 ? 'hoje' : `há ${pluralDays(info.daysSinceVisit)}`
    return info.lastVisitService
        ? `Último atendimento ${when} · ${info.lastVisitService}`
        : `Último atendimento ${when}`
}

// Why the "Chamar para agendar" action is unavailable, or null when it can be used.
export function sendBlockReason(info) {
    if (!info) return 'Não foi possível verificar o cliente.'
    if (info.returnStatus === 'scheduled') return 'Este cliente já tem um horário marcado.'
    if (info.returnStatus === 'opted_out' || info.remindersOptOut) return 'Este cliente pediu para não receber avisos.'
    if (info.returnStatus === 'no_history') return 'Este cliente ainda não tem atendimentos.'
    if (!info.whatsappNumber) return 'Telefone inválido. Edite o cliente para corrigir.'
    return null
}

export function firstName(name) {
    return (name || '').trim().split(/\s+/)[0] || 'tudo bem'
}

export function bookingLink(slug, origin = window.location.origin) {
    return `${origin}/book/${encodeURIComponent(slug || '')}`
}

export function renderReminderMessage(template, values) {
    const replacements = {
        nome: firstName(values.name),
        negocio: values.barbershop || 'a barbearia',
        dias: String(values.days ?? ''),
        link: values.link
    }
    return template.replace(/\{(nome|negocio|dias|link)\}/g, (_, key) => replacements[key])
}

// Moved to utils/whatsapp.js; re-exported so existing imports keep working.
export { whatsappUrl } from '../../../utils/whatsapp.js'
