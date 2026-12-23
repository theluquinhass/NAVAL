import { addDays, fortalezaToday, TIME_ZONE } from '../../../utils/dashboard.js'
import { formatTime } from './agendaDateTime.js'

const shortDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: TIME_ZONE })

function dayStartIso(day) {
    return new Date(`${day}T00:00:00-03:00`).toISOString()
}

/** Time range of a block as seen on `day`: "12:00 – 13:00", "Dia inteiro" or with dates when it spans days. */
export function blockRangeLabel(block, day) {
    const startsAt = new Date(block.starts_at).getTime()
    const endsAt = new Date(block.ends_at).getTime()
    const dayStart = new Date(dayStartIso(day)).getTime()
    const dayEnd = new Date(dayStartIso(addDays(day, 1))).getTime()
    if (startsAt <= dayStart && endsAt >= dayEnd) return 'Dia inteiro'
    const sameDay = fortalezaToday(new Date(startsAt)) === fortalezaToday(new Date(endsAt - 1))
    if (sameDay) return `${formatTime(block.starts_at)} – ${formatTime(block.ends_at)}`
    return `${shortDate.format(new Date(startsAt))} ${formatTime(block.starts_at)} – ${shortDate.format(new Date(endsAt))} ${formatTime(block.ends_at)}`
}

/** Blocks that overlap `day` (YYYY-MM-DD, Fortaleza). */
export function blocksOnDay(blocks, day) {
    const dayStart = new Date(dayStartIso(day)).getTime()
    const dayEnd = new Date(dayStartIso(addDays(day, 1))).getTime()
    return blocks.filter((block) => new Date(block.starts_at).getTime() < dayEnd && new Date(block.ends_at).getTime() > dayStart)
}

/** Short label of a block inside one day of the week grid. */
export function weekBlockLabel(block, day) {
    const startsAt = new Date(block.starts_at).getTime()
    const endsAt = new Date(block.ends_at).getTime()
    const startsBeforeDay = startsAt <= new Date(dayStartIso(day)).getTime()
    const endsAfterDay = endsAt >= new Date(dayStartIso(addDays(day, 1))).getTime()
    if (startsBeforeDay && endsAfterDay) return 'Bloqueado o dia todo'
    return startsBeforeDay ? `Bloqueado até ${formatTime(block.ends_at)}` : `Bloqueado ${formatTime(block.starts_at)}`
}

/** Day (YYYY-MM-DD, Fortaleza) a block starts on. */
export function blockStartDay(block) {
    return fortalezaToday(new Date(block.starts_at))
}

/** Label of a block in a list grouped by its first day: multi-day blocks show the last day. */
export function blockListLabel(block) {
    const startDay = blockStartDay(block)
    const lastDay = fortalezaToday(new Date(new Date(block.ends_at).getTime() - 1))
    if (startDay === lastDay) return blockRangeLabel(block, startDay)
    const startsAtMidnight = new Date(block.starts_at).getTime() === new Date(dayStartIso(startDay)).getTime()
    const endsAtMidnight = new Date(block.ends_at).getTime() === new Date(dayStartIso(addDays(lastDay, 1))).getTime()
    const lastDate = shortDate.format(new Date(`${lastDay}T12:00:00-03:00`))
    if (startsAtMidnight && endsAtMidnight) return `Dia inteiro até ${lastDate}`
    return blockRangeLabel(block, startDay)
}
