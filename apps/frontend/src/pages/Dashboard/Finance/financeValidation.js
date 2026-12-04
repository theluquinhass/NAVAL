import { parseMoneyInput } from '../../../utils/money.js'

/**
 * @param {string | number} value typed amount ("24,90", "R$ 24,90", "24.90")
 * @returns {boolean} true for a positive amount with at most two decimal places
 */
export function validAmount(value) {
    return parseMoneyInput(value) !== null
}
