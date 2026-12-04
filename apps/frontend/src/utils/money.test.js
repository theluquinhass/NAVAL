import { describe, expect, it } from 'vitest'
import { parseMoneyInput } from './money.js'

describe('valor em reais digitado', () => {
    it('aceita vírgula, ponto, R$ e milhar no formato brasileiro', () => {
        expect(parseMoneyInput('24,90')).toBe('24.90')
        expect(parseMoneyInput('24.90')).toBe('24.90')
        expect(parseMoneyInput(' R$ 24,90 ')).toBe('24.90')
        expect(parseMoneyInput('R$24,9')).toBe('24.90')
        expect(parseMoneyInput('35')).toBe('35.00')
        expect(parseMoneyInput('1.234,56')).toBe('1234.56')
        expect(parseMoneyInput('1,234.56')).toBe('1234.56')
        expect(parseMoneyInput(25.5)).toBe('25.50')
    })

    it('recusa valor vazio, negativo, com mais de duas casas ou com letras', () => {
        for (const value of ['', '  ', '-5', '24,905', 'abc', '24,9,0', '10.123', '1.234', null, undefined, '0']) {
            expect(parseMoneyInput(value), String(value)).toBeNull()
        }
    })

    it('aceita zero só quando permitido (ex.: custo)', () => {
        expect(parseMoneyInput('0', { allowZero: true })).toBe('0.00')
        expect(parseMoneyInput('0,00', { allowZero: true })).toBe('0.00')
    })
})
