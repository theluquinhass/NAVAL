import { isStrictIsoDateTime, rejectExtraFields, validateOptionalText } from './shared.js'

const ALLOWED_FIELDS = new Set(['startsAt', 'endsAt', 'reason'])
export const MAX_BLOCK_DAYS = 31
export const MAX_BLOCK_REASON_LENGTH = 80
const DAY_MS = 24 * 60 * 60 * 1000

/** Same limits as the schedule_blocks CHECKs (migration 202612140001). */
export function validateScheduleBlockPayload(body, { now = Date.now() } = {}) {
    const extraFieldsError = rejectExtraFields(body, ALLOWED_FIELDS)
    if (extraFieldsError) return { error: extraFieldsError }

    const { startsAt, endsAt } = body
    if (!isStrictIsoDateTime(startsAt) || !isStrictIsoDateTime(endsAt)) {
        return { error: 'Informe o início e o fim do bloqueio.' }
    }
    const start = Date.parse(startsAt)
    const end = Date.parse(endsAt)
    if (end <= start) return { error: 'O fim do bloqueio deve ser depois do início.' }
    if (end - start > MAX_BLOCK_DAYS * DAY_MS) return { error: `Um bloqueio pode ter no máximo ${MAX_BLOCK_DAYS} dias.` }
    if (end <= now) return { error: 'Esse horário já passou.' }

    const reason = validateOptionalText(body.reason, 'motivo', MAX_BLOCK_REASON_LENGTH)
    if (reason.error) return { error: reason.error }

    return { payload: { startsAt, endsAt, reason: reason.text } }
}
