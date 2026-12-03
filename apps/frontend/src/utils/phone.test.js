import { describe, expect, it } from 'vitest'
import { PHONE_CHARACTERS_PATTERN, hasBrAreaCode } from './phone.js'

describe('telefone', () => {
    it('aceita parêntese no início, +55 e separadores', () => {
        for (const phone of ['(84) 99999-1234', '+55 (11) 98765-4321', '84 9999.1234']) {
            expect(PHONE_CHARACTERS_PATTERN.test(phone), phone).toBe(true)
        }
        expect(PHONE_CHARACTERS_PATTERN.test(')84 99999-1234')).toBe(false)
        expect(PHONE_CHARACTERS_PATTERN.test('abc')).toBe(false)
    })

    it('reconhece quando o número tem DDD (como o backend)', () => {
        for (const phone of ['(11) 98765-4321', '+55 11 98765-4321', '(011) 98765-4321', '11 8765-4321', '(51) 3221-0000']) {
            expect(hasBrAreaCode(phone), phone).toBe(true)
        }
        for (const phone of ['98765-4321', '987654321', '8765-4321', '']) {
            expect(hasBrAreaCode(phone), phone).toBe(false)
        }
    })
})
