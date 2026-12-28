// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

let referral
beforeEach(async () => {
    vi.resetModules()
    window.localStorage.clear()
    window.sessionStorage.clear()
    referral = await import('./referral.js')
})

describe('código de indicação', () => {
    it('vale durante a visita, mesmo quando o endereço muda', () => {
        referral.captureReferral('?utm_source=x&ref=JOAO-7k2m')
        expect(referral.referralCodeFor('')).toBe('joao-7k2m')
        expect(referral.referralCodeFor('?ref=ana-9x9x')).toBe('ana-9x9x')
    })

    it('ignora código ausente ou fora do formato', () => {
        for (const search of ['', '?ref=', '?ref=a', '?ref=<script>', `?ref=${'a'.repeat(41)}`]) {
            referral.captureReferral(search)
            expect(referral.referralCodeFor(search)).toBeNull()
        }
    })

    it('não grava nada no navegador (Política de Privacidade, item 3)', () => {
        referral.captureReferral('?ref=joao-7k2m')
        expect(window.localStorage.length).toBe(0)
        expect(window.sessionStorage.length).toBe(0)
        expect(document.cookie).toBe('')
    })

    it('monta o link para compartilhar', () => {
        expect(referral.referralUrl('joao-7k2m', 'https://naval.test')).toBe('https://naval.test/?ref=joao-7k2m')
    })
})
