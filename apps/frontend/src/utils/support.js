import { whatsappUrl } from './whatsapp.js'

// Owner support goes straight to the NAVAL team's WhatsApp for now. Change the
// number here (country code + DDD + number, digits only).
export const SUPPORT_WHATSAPP_NUMBER = '5584996590488'

/**
 * Prefilled support message, so the team knows who is asking. Lines without
 * data (e.g. a profile without slug) are left out.
 * @param {{ barbershop?: string, slug?: string, email?: string, origin?: string }} info
 */
export function supportMessage({ barbershop, slug, email, origin } = {}) {
    return [
        'Olá! Preciso de ajuda com o NAVAL.',
        barbershop && `Barbearia: ${barbershop}`,
        slug && origin && `Link: ${origin}/book/${encodeURIComponent(slug)}`,
        email && `E-mail da conta: ${email}`
    ].filter(Boolean).join('\n')
}

export function supportWhatsappUrl(info) {
    return whatsappUrl(SUPPORT_WHATSAPP_NUMBER, supportMessage(info))
}
