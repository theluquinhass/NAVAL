// Mirrors apps/backend/src/validation/phone.js. The database
// (normalize_br_phone, migration 202612030001) decides the customer.

// Digits, spaces, dots, dashes and parentheses; may start with + or "(".
export const PHONE_CHARACTERS_PATTERN = /^\+?[0-9(][0-9().\s-]*[0-9]$/
export const AREA_CODE_REQUIRED_MESSAGE = 'Informe o telefone com DDD. Ex.: (11) 98765-4321.'

/** True when the number has its DDD (10 or 11 digits after dropping 0 and +55). */
export function hasBrAreaCode(phone) {
    let digits = String(phone ?? '').replace(/\D/g, '').replace(/^0+/, '')
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
        digits = digits.slice(2)
    }
    return digits.length === 10 || digits.length === 11
}
