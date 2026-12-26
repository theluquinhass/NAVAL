import { describe, expect, it } from 'vitest'
import { normalizeSlug } from './slug.js'

describe('normalizeSlug', () => {
    it('converte acentos, espaços e símbolos em endereço', () => {
        expect(normalizeSlug(' Barbearia do Zé ')).toBe('barbearia-do-ze')
    })

    it('corta o endereço sugerido em 80 caracteres, que é o limite do servidor', () => {
        expect(normalizeSlug('a'.repeat(90))).toBe('a'.repeat(80))
    })

    it('não deixa hífen no fim depois do corte', () => {
        const slug = normalizeSlug(`${'a'.repeat(79)} barbearia`)
        expect(slug).toBe('a'.repeat(79))
    })
})
