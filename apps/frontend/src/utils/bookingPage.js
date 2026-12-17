// Personalization of the public booking page. Same colours, sizes and limits as
// the API (bookingPageValidation.js) and the database (202612170001).
// The colours themselves are in pages/Booking/accents.css.
export const BOOKING_ACCENTS = [
    { id: null, label: 'Dourado' },
    { id: 'blue', label: 'Azul' },
    { id: 'green', label: 'Verde' },
    { id: 'red', label: 'Vermelho' },
    { id: 'purple', label: 'Roxo' },
    { id: 'graphite', label: 'Grafite' }
]

export const MAX_WELCOME_LENGTH = 160
export const MAX_IMAGE_BYTES = 300 * 1024

export const BOOKING_IMAGES = {
    cover: { width: 1200, height: 630, label: 'Foto de capa' },
    logo: { width: 512, height: 512, label: 'Logo' }
}

/** Address of a saved photo, from the path the API returns. */
export function bookingImageUrl(path) {
    return path ? `${import.meta.env.VITE_API_URL || '/api'}${path}` : ''
}
