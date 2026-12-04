// Money typed by Brazilian users: "24,90", "R$ 24,90", "1.234,56" or "24.90".
// Mirrors normalizeMoneyText() in apps/backend/src/validation/shared.js.
const NORMALIZED_PATTERN = /^\d+(?:\.\d{1,2})?$/

function normalizeMoneyText(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null
    if (typeof value !== 'string') return null
    let text = value.replace(/R\$/gi, '').replace(/\s+/g, '')
    if (!text) return null
    const lastComma = text.lastIndexOf(',')
    const lastDot = text.lastIndexOf('.')
    if (lastComma >= 0 && lastDot >= 0) {
        // The separator that comes last is the decimal one.
        text = lastComma > lastDot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '')
    } else if (lastComma >= 0) {
        text = text.replace(',', '.')
    }
    // A dot alone is always the decimal separator ("10.123" is refused, never 10123).
    return NORMALIZED_PATTERN.test(text) ? text : null
}

/**
 * Normalized amount ("24.90") for the API, or null when the value is not a
 * valid amount with at most two decimal places.
 * @param {string|number|null|undefined} value
 * @param {{ allowZero?: boolean }} [options] allowZero for optional costs
 */
export function parseMoneyInput(value, { allowZero = false } = {}) {
    const text = normalizeMoneyText(value)
    if (text === null) return null
    const amount = Number(text)
    if (!Number.isFinite(amount) || amount < (allowZero ? 0 : 0.01)) return null
    return amount.toFixed(2)
}
