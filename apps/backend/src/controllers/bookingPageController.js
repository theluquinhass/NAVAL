import { deleteBookingImage, getBookingPage, getPublicBookingImage, saveBookingImage, saveBookingPage } from '../services/bookingPageService.js'
import { cleanJpeg } from '../services/jpeg.js'
import { BOOKING_IMAGES, isBookingImageKind, validateBookingPage } from '../validation/bookingPageValidation.js'
import { isSlug } from '../validation/profileValidation.js'
import { isSubscriptionRequiredError, respondSubscriptionRequired } from '../middlewares/requireSubscription.js'

const IMAGE_NOT_FOUND = { error: 'Foto não encontrada.', code: 'IMAGE_NOT_FOUND' }
const INVALID_IMAGE = { error: 'Não foi possível usar esta foto. Escolha outra imagem.', code: 'INVALID_IMAGE' }

function handleError(error, res) {
    if (error.message === 'BARBERSHOP_NOT_FOUND') {
        return res.status(404).json({ error: 'Perfil da barbearia não encontrado.', code: 'BARBERSHOP_NOT_FOUND' })
    }
    if (isSubscriptionRequiredError(error)) return respondSubscriptionRequired(res)
    console.error(`[booking-page] ${error.message}`, error.cause?.code ?? '', error.cause?.message ?? '')
    return res.status(500).json({ error: 'Não foi possível atualizar sua página. Tente de novo.', code: 'BOOKING_PAGE_FAILED' })
}

export async function getBookingPageController(req, res) {
    try {
        return res.status(200).json({ page: await getBookingPage(req.accessToken, req.user.id) })
    } catch (error) {
        return handleError(error, res)
    }
}

export async function putBookingPageController(req, res) {
    const validation = validateBookingPage(req.body)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })
    try {
        return res.status(200).json({ page: await saveBookingPage(req.accessToken, req.user.id, validation.page) })
    } catch (error) {
        return handleError(error, res)
    }
}

// Body: the JPEG itself (express.raw in the route), not a form.
export async function putBookingImageController(req, res) {
    const { kind } = req.params
    if (!isBookingImageKind(kind)) return res.status(404).json(IMAGE_NOT_FOUND)
    const jpeg = cleanJpeg(req.body, BOOKING_IMAGES[kind])
    if (!jpeg) return res.status(400).json(INVALID_IMAGE)
    try {
        return res.status(200).json({ page: await saveBookingImage(req.accessToken, req.user.id, kind, jpeg) })
    } catch (error) {
        return handleError(error, res)
    }
}

export async function deleteBookingImageController(req, res) {
    const { kind } = req.params
    if (!isBookingImageKind(kind)) return res.status(404).json(IMAGE_NOT_FOUND)
    try {
        return res.status(200).json({ page: await deleteBookingImage(req.accessToken, req.user.id, kind) })
    } catch (error) {
        return handleError(error, res)
    }
}

/** Public: the photo shown on the booking page and in link previews. */
export async function getPublicBookingImageController(req, res) {
    const { slug, kind } = req.params
    if (!isBookingImageKind(kind) || !isSlug(slug)) return res.status(404).json(IMAGE_NOT_FOUND)
    try {
        const jpeg = await getPublicBookingImage(slug, kind, String(req.query.v ?? ''))
        if (!jpeg) return res.status(404).set('Cache-Control', 'no-store').json(IMAGE_NOT_FOUND)
        return res.status(200)
            .set('Content-Type', 'image/jpeg')
            .set('X-Content-Type-Options', 'nosniff')
            // A day, not forever: a photo the owner or the admin removes must
            // stop being shown soon. A new photo has a new URL (?v=).
            .set('Cache-Control', 'public, max-age=86400')
            .send(jpeg)
    } catch (error) {
        console.error(`[booking-page] ${error.message}`, error.cause?.code ?? '', error.cause?.message ?? '')
        return res.status(500).json({ error: 'Não foi possível carregar a foto.', code: 'BOOKING_IMAGE_FAILED' })
    }
}

/** Errors of the raw body parser (too big, connection cut). */
export function handleImageUploadError(error, req, res, next) {
    if (error.type === 'entity.too.large') {
        return res.status(413).json({ error: 'A foto ficou grande demais. Escolha outra imagem.', code: 'IMAGE_TOO_LARGE' })
    }
    return next(error)
}

export default {
    deleteBookingImageController,
    getBookingPageController,
    getPublicBookingImageController,
    handleImageUploadError,
    putBookingImageController,
    putBookingPageController
}
