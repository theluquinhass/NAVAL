// Same list as the database (202612170001) and the frontend (utils/bookingPage.js).
export const BOOKING_ACCENTS = ['blue', 'green', 'red', 'purple', 'graphite']
export const MAX_WELCOME_LENGTH = 160

/** Photo kinds and the exact size the panel crops them to. */
export const BOOKING_IMAGES = {
    cover: { width: 1200, height: 630 },
    logo: { width: 512, height: 512 }
}

// Control characters and broken emoji halves (Postgres refuses them) and the
// marks that reverse the text direction (used to disguise words).
const UNSAFE_CHARACTERS = /[\p{Cc}\p{Cs}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu
const VISIBLE_CHARACTER = /[^\p{Cf}\p{Z}]/u

export function isBookingImageKind(kind) {
    return Object.hasOwn(BOOKING_IMAGES, kind)
}

/** Body of PUT /profile/booking-page. null means the NAVAL default. */
export function validateBookingPage(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Dados inválidos.' }

    const accent = body.accent ?? null
    if (accent !== null && !BOOKING_ACCENTS.includes(accent)) return { error: 'Escolha uma das cores disponíveis.' }

    const message = body.welcomeMessage ?? ''
    if (typeof message !== 'string') return { error: 'Informe uma mensagem válida.' }
    const cleaned = message.replace(UNSAFE_CHARACTERS, ' ').replace(/\s+/g, ' ').trim()
    const welcomeMessage = VISIBLE_CHARACTER.test(cleaned) ? cleaned : ''
    if (welcomeMessage.length > MAX_WELCOME_LENGTH) {
        return { error: `A mensagem pode ter no máximo ${MAX_WELCOME_LENGTH} caracteres.` }
    }
    return { page: { accent, welcomeMessage: welcomeMessage || null } }
}
