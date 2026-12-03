// Phone rules shared by appointment and customer validation. The database
// (public.normalize_br_phone, migration 202612030001) decides which customer
// a number belongs to; these checks only reject malformed input early.

// Digits, spaces, dots, dashes and parentheses; may start with + or "(".
export const PHONE_CHARACTERS_PATTERN = /^\+?[0-9(][0-9().\s-]*[0-9]$/
export const AREA_CODE_REQUIRED_MESSAGE = 'Informe o telefone com DDD. Ex.: (11) 98765-4321.'

/**
 * True when a Brazilian number carries its DDD: after dropping the trunk
 * zero and +55, it has 10 (landline / mobile without the 9) or 11 digits.
 * @param {string} phone
 */
export function hasBrAreaCode(phone) {
    let digits = String(phone ?? '').replace(/\D/g, '').replace(/^0+/, '')
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
        digits = digits.slice(2)
    }
    return digits.length === 10 || digits.length === 11
}
