import { isStrictIsoDateTime } from './shared.js'

const SETTINGS_FIELDS = ['email', 'sound']

/** { settings: { email, sound } } or { error }. Both fields are required booleans. */
export function validateNotificationSettings(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'Informe as preferências de aviso.' }
    }
    if (Object.keys(body).some((key) => !SETTINGS_FIELDS.includes(key))) {
        return { error: 'O payload contém campos não permitidos.' }
    }
    if (typeof body.email !== 'boolean' || typeof body.sound !== 'boolean') {
        return { error: 'As opções de aviso devem ser verdadeiro ou falso.' }
    }
    return { settings: { email: body.email, sound: body.sound } }
}

/** { since: string|null } or { error }. */
export function validateSince(value) {
    if (value === undefined || value === '') return { since: null }
    if (!isStrictIsoDateTime(value)) return { error: 'Informe uma data válida em "since".' }
    return { since: value }
}
