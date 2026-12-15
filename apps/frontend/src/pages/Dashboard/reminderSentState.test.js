import { markReminded, wasReminded } from './reminderSentState.js'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-12-14T15:00:00.000Z')

describe('reminderSentState', () => {
    beforeEach(() => window.localStorage.clear())

    it('lembra quais agendamentos já receberam o lembrete', () => {
        expect(wasReminded('a1')).toBe(false)
        markReminded('a1', NOW)
        expect(wasReminded('a1')).toBe(true)
    })

    it('apaga marcas antigas ao gravar uma nova, sem tocar no resto do armazenamento', () => {
        window.localStorage.setItem('naval-reminded:velho', String(NOW - 4 * DAY))
        window.localStorage.setItem('naval-reminded:legado', '1')
        window.localStorage.setItem('naval-reminded:ontem', String(NOW - DAY))
        window.localStorage.setItem('outra-chave', 'x')

        markReminded('hoje', NOW)

        expect(wasReminded('velho')).toBe(false)
        expect(wasReminded('legado')).toBe(false)
        expect(wasReminded('ontem')).toBe(true)
        expect(wasReminded('hoje')).toBe(true)
        expect(window.localStorage.getItem('outra-chave')).toBe('x')
    })
})
