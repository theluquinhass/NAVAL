import { TIME_ZONE } from './dashboard.js'

// Calendar reminders for the end customer: an RFC 5545 .ics file (with an
// alarm) and a Google Calendar link. Everything is built client-side from data
// already on screen, so no public endpoint can leak other appointments.
// The saved event is static: it does not follow a later cancellation.

const DEFAULT_ALARM_MINUTES = 60
const ICS_LINE_OCTETS = 75
const UID_DOMAIN = 'naval'
const GOOGLE_CALENDAR_URL = 'https://calendar.google.com/calendar/render'

const encoder = new TextEncoder()

/** @param {string} isoInstant @param {number} minutes @returns {string} */
export function addMinutes(isoInstant, minutes) {
    return new Date(new Date(isoInstant).getTime() + minutes * 60_000).toISOString()
}

// 2026-12-01T13:30:00.000Z -> 20261201T133000Z
function utcStamp(value) {
    return new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

function escapeText(value) {
    return String(value ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\r?\n/g, '\\n')
}

// RFC 5545 §3.1: fold lines longer than 75 octets with CRLF + one space,
// never splitting a multibyte character.
function foldLine(line) {
    const parts = []
    let current = ''
    let size = 0
    for (const char of line) {
        const octets = encoder.encode(char).length
        const limit = parts.length === 0 ? ICS_LINE_OCTETS : ICS_LINE_OCTETS - 1
        if (size + octets > limit) {
            parts.push(current)
            current = ''
            size = 0
        }
        current += char
        size += octets
    }
    return [...parts, current].join('\r\n ')
}

/**
 * @param {{ uid: string, title: string, description?: string, location?: string,
 *   startsAt: string, endsAt: string, alarmMinutes?: number, now?: Date }} event
 * @returns {string}
 */
export function buildIcs({
    uid, title, description = '', location = '', startsAt, endsAt,
    alarmMinutes = DEFAULT_ALARM_MINUTES, now = new Date()
}) {
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//NAVAL//Agendamento//PT-BR',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${utcStamp(now)}`,
        `DTSTART:${utcStamp(startsAt)}`,
        `DTEND:${utcStamp(endsAt)}`,
        `SUMMARY:${escapeText(title)}`,
        description ? `DESCRIPTION:${escapeText(description)}` : null,
        location ? `LOCATION:${escapeText(location)}` : null,
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeText(title)}`,
        `TRIGGER:-PT${alarmMinutes}M`,
        'END:VALARM',
        'END:VEVENT',
        'END:VCALENDAR'
    ]
    return `${lines.filter(Boolean).map(foldLine).join('\r\n')}\r\n`
}

/** @param {string} ics @returns {string} */
export function icsDataUrl(ics) {
    return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`
}

/**
 * Google Calendar ignores alarms in links; the user's default notification applies.
 * @param {{ title: string, description?: string, location?: string, startsAt: string, endsAt: string }} event
 * @returns {string}
 */
export function googleCalendarUrl({ title, description = '', location = '', startsAt, endsAt }) {
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: title,
        dates: `${utcStamp(startsAt)}/${utcStamp(endsAt)}`,
        details: description,
        location,
        ctz: TIME_ZONE
    })
    return `${GOOGLE_CALENDAR_URL}?${params}`
}

/**
 * @param {{ id?: string, barbershop: string, service: string, startsAt: string, endsAt: string }} appointment
 */
export function appointmentEvent({ id, barbershop, service, startsAt, endsAt }) {
    return {
        uid: `${id || startsAt}@${UID_DOMAIN}`,
        title: `${service} – ${barbershop}`,
        description: `Seu horário na ${barbershop}. Chegue com alguns minutos de antecedência.`,
        location: barbershop,
        startsAt,
        endsAt
    }
}

/**
 * Mirrors public.normalize_br_phone (SQL): optional 55 prefix + 10/11 digits.
 * @param {string | null | undefined} phone
 * @returns {string | null} international number for wa.me, or null
 */
// Mirrors public.normalize_br_phone() (migration 202612030001): drops the
// trunk zero and +55, and adds the 9 to a mobile typed without it.
export function brWhatsappNumber(phone) {
    let digits = String(phone ?? '').replace(/\D/g, '').replace(/^0+/, '')
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
        digits = digits.slice(2)
    }
    if (digits.length === 10 && /[6-9]/.test(digits[2])) {
        digits = `${digits.slice(0, 2)}9${digits.slice(2)}`
    }
    return digits.length === 10 || digits.length === 11 ? `55${digits}` : null
}

function formatDayAndTime(isoInstant) {
    const date = new Date(isoInstant)
    const day = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: TIME_ZONE }).format(date)
    const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE }).format(date)
    return `${day} às ${time}`
}

/**
 * WhatsApp text the owner sends to confirm an appointment.
 * @param {{ customerName: string, barbershop: string, service: string, startsAt: string, calendarUrl: string }} values
 * @returns {string}
 */
export function appointmentConfirmationMessage({ customerName, barbershop, service, startsAt, calendarUrl }) {
    const firstName = String(customerName ?? '').trim().split(/\s+/)[0]
    const greeting = firstName ? `Olá, ${firstName}!` : 'Olá!'
    return [
        `${greeting} Seu horário na ${barbershop} está confirmado.`,
        `Serviço: ${service}`,
        `Quando: ${formatDayAndTime(startsAt)}`,
        '',
        `Adicione à sua agenda para receber um lembrete: ${calendarUrl}`
    ].join('\n')
}

/**
 * WhatsApp text the owner sends the day before to remind the customer. Part of
 * the booked service (LGPD art. 7º, V): no promotion, so it never turns into marketing.
 * @param {{ customerName: string, barbershop: string, service: string, startsAt: string }} values
 * @returns {string}
 */
export function appointmentReminderMessage({ customerName, barbershop, service, startsAt }) {
    const firstName = String(customerName ?? '').trim().split(/\s+/)[0]
    const greeting = firstName ? `Olá, ${firstName}!` : 'Olá!'
    return [
        `${greeting} Passando para lembrar do seu horário na ${barbershop}.`,
        `Serviço: ${service}`,
        `Quando: ${formatDayAndTime(startsAt)}`,
        '',
        'Se não puder vir, me avise por aqui para eu liberar o horário.'
    ].join('\n')
}

/**
 * WhatsApp text the owner sends after cancelling an appointment, explaining why.
 * @param {{ customerName: string, barbershop: string, service: string, startsAt: string, reason?: string }} values
 * @returns {string}
 */
export function appointmentCancellationMessage({ customerName, barbershop, service, startsAt, reason = '' }) {
    const firstName = String(customerName ?? '').trim().split(/\s+/)[0]
    const greeting = firstName ? `Olá, ${firstName}!` : 'Olá!'
    const explanation = String(reason ?? '').trim()
    return [
        `${greeting} Infelizmente precisei cancelar seu horário na ${barbershop}.`,
        `Serviço: ${service}`,
        `Quando: ${formatDayAndTime(startsAt)}`,
        ...(explanation ? [`Motivo: ${explanation}`] : []),
        '',
        'Desculpe o transtorno. Se quiser remarcar, é só me responder por aqui.'
    ].join('\n')
}
