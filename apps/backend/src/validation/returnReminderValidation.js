import { isUuid } from './shared.js'

// Return reminder ("aviso de retorno") rules; see docs/specs/aviso-de-retorno.md.
export const MIN_RETURN_INTERVAL_DAYS = 1
export const MAX_RETURN_INTERVAL_DAYS = 365
export const MAX_TEMPLATE_LENGTH = 600
export const MAX_REMINDER_MESSAGE_LENGTH = 1000
export const TEMPLATE_PLACEHOLDERS = ['nome', 'negocio', 'dias', 'link']
export const DEFAULT_REMINDER_TEMPLATE = 'Oi, {nome}! Aqui é {negocio}. Já faz {dias} dias desde o seu último atendimento. '
    + 'Quer marcar um novo horário? É só escolher aqui: {link}.'
// Closes every reminder and cannot be edited by the owner: the customer must
// always have an easy way to stop (LGPD, art. 18; legitimate interest, art. 10).
export const REMINDER_OPT_OUT_NOTICE = 'Se não quiser mais receber avisos, é só responder esta mensagem.'
export const APPOINTMENT_STATUS_TRANSITIONS = ['no_show', 'confirmed', 'cancelled']

function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function rejectUnknownFields(body, allowed) {
    return Object.keys(body).some((key) => !allowed.includes(key))
        ? 'O payload contém campos não permitidos.'
        : null
}

export function validateReturnStatusFilter(value) {
    if (value === undefined || value === '') return { returnStatus: null }
    if (value !== 'due') return { error: 'Filtro de retorno inválido. Use returnStatus=due.' }
    return { returnStatus: 'due' }
}

export function validateReminderTemplate(value) {
    if (value === null) return { template: null }
    if (typeof value !== 'string' || !value.trim()) {
        return { error: 'Informe a mensagem padrão do aviso.' }
    }
    const template = value.trim()
    if (template.length > MAX_TEMPLATE_LENGTH) {
        return { error: `A mensagem deve ter no máximo ${MAX_TEMPLATE_LENGTH} caracteres.` }
    }
    const placeholders = [...template.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1])
    const unknown = placeholders.filter((name) => !TEMPLATE_PLACEHOLDERS.includes(name))
    if (unknown.length > 0) {
        return { error: `Variável desconhecida na mensagem: {${unknown[0]}}. Use {nome}, {negocio}, {dias} ou {link}.` }
    }
    if (!placeholders.includes('link')) {
        return { error: 'A mensagem precisa conter {link} para o cliente conseguir agendar.' }
    }
    return { template }
}

export function validateReturnReminderSettings(body) {
    if (!isPlainObject(body)) return { error: 'Informe as configurações do aviso de retorno.' }
    const unknownFields = rejectUnknownFields(body, ['returnIntervalDays', 'reminderTemplate'])
    if (unknownFields) return { error: unknownFields }

    const days = body.returnIntervalDays
    if (!Number.isInteger(days) || days < MIN_RETURN_INTERVAL_DAYS || days > MAX_RETURN_INTERVAL_DAYS) {
        return { error: `O prazo de retorno deve ser um número inteiro de ${MIN_RETURN_INTERVAL_DAYS} a ${MAX_RETURN_INTERVAL_DAYS} dias.` }
    }

    const template = validateReminderTemplate(body.reminderTemplate === undefined ? null : body.reminderTemplate)
    if (template.error) return { error: template.error }

    return { settings: { returnIntervalDays: days, reminderTemplate: template.template } }
}

export function validateReminderPayload(body) {
    if (!isPlainObject(body)) return { error: 'Informe os dados do aviso.' }
    const unknownFields = rejectUnknownFields(body, ['message', 'idempotencyKey'])
    if (unknownFields) return { error: unknownFields }

    if (typeof body.message !== 'string' || !body.message.trim()) {
        return { error: 'Informe a mensagem enviada.' }
    }
    const message = body.message.trim()
    if (message.length > MAX_REMINDER_MESSAGE_LENGTH) {
        return { error: `A mensagem deve ter no máximo ${MAX_REMINDER_MESSAGE_LENGTH} caracteres.` }
    }
    if (!message.endsWith(REMINDER_OPT_OUT_NOTICE)) {
        return { error: 'A mensagem precisa terminar com o aviso de como parar de receber.' }
    }
    if (!isUuid(body.idempotencyKey)) {
        return { error: 'Chave de idempotência inválida.' }
    }
    return { payload: { message, idempotencyKey: body.idempotencyKey.toLowerCase() } }
}

export function validateOptOutPayload(body) {
    if (!isPlainObject(body)) return { error: 'Informe a preferência de avisos.' }
    const unknownFields = rejectUnknownFields(body, ['remindersOptOut'])
    if (unknownFields) return { error: unknownFields }
    if (typeof body.remindersOptOut !== 'boolean') {
        return { error: 'O campo remindersOptOut deve ser verdadeiro ou falso.' }
    }
    return { payload: { remindersOptOut: body.remindersOptOut } }
}

export function validateAppointmentStatusPayload(body) {
    if (!isPlainObject(body)) return { error: 'Informe o novo status do agendamento.' }
    const unknownFields = rejectUnknownFields(body, ['status'])
    if (unknownFields) return { error: unknownFields }
    if (!APPOINTMENT_STATUS_TRANSITIONS.includes(body.status)) {
        return { error: 'Status inválido. Use cancelled (cancelar), no_show (faltou) ou confirmed (desfazer).' }
    }
    return { status: body.status }
}
