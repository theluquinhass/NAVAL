import { describe, expect, it } from 'vitest'
import { SUPPORT_WHATSAPP_NUMBER, supportMessage, supportWhatsappUrl } from './support.js'

const INFO = { barbershop: 'Barbearia do Zé', slug: 'ze', email: 'ze@barbearia.com', origin: 'https://appnaval.com' }

describe('suporte pelo WhatsApp', () => {
    it('monta a mensagem com barbearia, link de agendamento e e-mail da conta', () => {
        expect(supportMessage(INFO)).toBe([
            'Olá! Preciso de ajuda com o NAVAL.',
            'Barbearia: Barbearia do Zé',
            'Link: https://appnaval.com/book/ze',
            'E-mail da conta: ze@barbearia.com'
        ].join('\n'))
    })

    it('omite as linhas sem dado', () => {
        expect(supportMessage({ email: 'ze@barbearia.com' }))
            .toBe('Olá! Preciso de ajuda com o NAVAL.\nE-mail da conta: ze@barbearia.com')
        expect(supportMessage({})).toBe('Olá! Preciso de ajuda com o NAVAL.')
    })

    it('abre a conversa com o número de suporte e o texto codificado', () => {
        const url = new URL(supportWhatsappUrl(INFO))
        expect(SUPPORT_WHATSAPP_NUMBER).toBe('5584996590488')
        expect(url.origin + url.pathname).toBe('https://wa.me/5584996590488')
        expect(url.searchParams.get('text')).toBe(supportMessage(INFO))
    })
})
