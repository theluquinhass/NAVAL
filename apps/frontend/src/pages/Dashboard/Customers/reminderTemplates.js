// Ready-made reminder messages and helpers for editing a custom one.
// Templates use {nome}, {negocio}, {dias} and {link}; the API requires {link}.

export const CUSTOM_TEMPLATE_ID = 'personalizada'

export const REMINDER_FIELDS = [
    { key: 'nome', label: 'Nome do cliente' },
    { key: 'negocio', label: 'Nome da barbearia' },
    { key: 'dias', label: 'Dias sem vir' },
    { key: 'link', label: 'Link de agendamento' }
]

const KNOWN_KEYS = REMINDER_FIELDS.map((field) => field.key)
// Fallback for the fixed closing line; the API sends the authoritative text
// (optOutNotice) and refuses to record a reminder without it.
export const DEFAULT_OPT_OUT_NOTICE = 'Se não quiser mais receber avisos, é só responder esta mensagem.'

/**
 * @param {string} defaultTemplate the server default, offered as "Amigável"
 * @returns {{ id: string, label: string, template: string }[]}
 */
export function presetTemplates(defaultTemplate) {
    return [
        { id: 'amigavel', label: 'Amigável', template: defaultTemplate },
        {
            id: 'curta',
            label: 'Curta',
            template: 'Oi, {nome}! Bora dar aquele trato no visual? Agende seu horário: {link}.'
        },
        {
            id: 'saudade',
            label: 'Com saudade',
            template: '{nome}, sentimos sua falta! Aqui é {negocio}, já faz {dias} dias desde o seu último corte. '
                + 'Que tal voltar? Escolha seu horário: {link}.'
        }
    ]
}

export function matchPreset(template, presets) {
    const trimmed = (template || '').trim()
    return presets.find((preset) => preset.template.trim() === trimmed)?.id ?? CUSTOM_TEMPLATE_ID
}

/** Inserts {key} replacing the selection; returns the new text and caret position. */
export function insertField(text, selectionStart, selectionEnd, key) {
    const before = text.slice(0, selectionStart)
    const after = text.slice(selectionEnd)
    const spacer = before && /\S$/.test(before) ? ' ' : ''
    const inserted = `${spacer}{${key}}`
    return { text: before + inserted + after, cursor: before.length + inserted.length }
}

/** Appends the booking link when the owner forgot it, so the API accepts the message. */
export function ensureLink(template) {
    const trimmed = (template || '').trim()
    return trimmed.includes('{link}') ? trimmed : `${trimmed} Agende aqui: {link}`
}

/** First {placeholder} the API would reject, or null. */
export function unknownField(template) {
    const match = [...(template || '').matchAll(/\{([^{}]*)\}/g)].find((found) => !KNOWN_KEYS.includes(found[1]))
    return match ? match[0] : null
}

/** The message actually sent: the owner's text plus the fixed opt-out line. */
export function withOptOutNotice(message, notice = DEFAULT_OPT_OUT_NOTICE) {
    return `${(message || '').trim()}\n\n${notice}`
}
