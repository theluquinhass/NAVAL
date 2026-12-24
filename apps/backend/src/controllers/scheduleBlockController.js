import { createScheduleBlock, deleteScheduleBlock as removeScheduleBlock, listScheduleBlocks } from '../services/scheduleBlockService.js'
import { validateScheduleBlockPayload } from '../validation/scheduleBlockValidation.js'
import { isUuid, validatePeriod } from '../validation/shared.js'

const KNOWN_ERRORS = {
    BARBERSHOP_NOT_FOUND: [404, 'Barbearia não encontrada.'],
    BLOCK_NOT_FOUND: [404, 'Bloqueio não encontrado.'],
    BLOCK_CONFLICT: [409, 'Já tem cliente marcado nesse intervalo. Cancele ou remarque o horário antes de bloquear.']
}

const TIME_ZONE = 'America/Fortaleza'

function formatWhen(iso) {
    const date = new Date(iso)
    const part = (options) => new Intl.DateTimeFormat('pt-BR', { timeZone: TIME_ZONE, ...options }).format(date)
    return `${part({ weekday: 'short' })} ${part({ day: '2-digit', month: '2-digit' })} às ${part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`
}

/** "Bia, sex. 26/12 às 14:00 (e mais 2)" — tells the owner which booking is in the way. */
function conflictMessage({ customerName, startsAt, count }) {
    const others = count > 1 ? ` (e mais ${count - 1})` : ''
    return `Já tem cliente marcado nesse intervalo: ${customerName}, ${formatWhen(startsAt)}${others}. Cancele ou remarque antes de bloquear.`
}

function respondError(res, error) {
    if (error.message === 'BLOCK_CONFLICT' && error.conflict) {
        return res.status(409).json({ error: conflictMessage(error.conflict), code: 'BLOCK_CONFLICT' })
    }
    const known = KNOWN_ERRORS[error.message]
    if (known) return res.status(known[0]).json({ error: known[1], code: error.message })
    console.error(`[schedule-blocks] ${error.message}`, error.cause?.code ?? '', error.cause?.message ?? '')
    return res.status(500).json({ error: 'Não foi possível atualizar os bloqueios da agenda.', code: 'SCHEDULE_BLOCK_FAILED' })
}

function validationError(res, error) {
    return res.status(400).json({ error, code: 'VALIDATION_ERROR' })
}

export async function getScheduleBlocks(req, res) {
    const validation = validatePeriod(req.query)
    if (validation.error) return validationError(res, validation.error)
    try {
        const blocks = await listScheduleBlocks(req.accessToken, req.user.id, validation.period.from, validation.period.to)
        return res.status(200).json({ blocks })
    } catch (error) {
        return respondError(res, error)
    }
}

export async function postScheduleBlock(req, res) {
    const validation = validateScheduleBlockPayload(req.body)
    if (validation.error) return validationError(res, validation.error)
    try {
        const block = await createScheduleBlock(req.accessToken, req.user.id, validation.payload)
        return res.status(201).json({ block })
    } catch (error) {
        return respondError(res, error)
    }
}

export async function deleteScheduleBlock(req, res) {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Bloqueio inválido.', code: 'INVALID_ID' })
    try {
        await removeScheduleBlock(req.accessToken, req.user.id, req.params.id)
        return res.status(204).end()
    } catch (error) {
        return respondError(res, error)
    }
}

export default { getScheduleBlocks, postScheduleBlock, deleteScheduleBlock }
