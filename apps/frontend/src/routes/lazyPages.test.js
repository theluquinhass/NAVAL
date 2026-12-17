import { describe, expect, it, vi } from 'vitest'
import { pagesForPath, preloadPages } from './lazyPages.js'

describe('páginas carregadas sob demanda', () => {
    it('cada endereço adianta só a própria página', () => {
        expect(pagesForPath('/')).toEqual(['landing'])
        expect(pagesForPath('/book/barbearia-do-ze')).toEqual(['booking'])
        expect(pagesForPath('/login/')).toEqual(['login'])
        expect(pagesForPath('/termos/versoes/2026-12-09')).toEqual(['legal'])
        expect(pagesForPath('/privacidade')).toEqual(['legal'])
        expect(pagesForPath('/dashboard')).toEqual(['dashboardLayout', 'dashboardHome'])
        expect(pagesForPath('/dashboard/agenda')).toEqual(['dashboardLayout'])
        expect(pagesForPath('/endereco-desconhecido')).toEqual([])
    })

    it('uma falha ao adiantar não vira erro solto: a tela pede de novo e avisa', async () => {
        const booking = vi.fn().mockRejectedValue(new TypeError('Failed to fetch dynamically imported module'))
        expect(() => preloadPages('/book/ze', { booking })).not.toThrow()
        await Promise.resolve()
        expect(booking).toHaveBeenCalledTimes(1)
    })
})
