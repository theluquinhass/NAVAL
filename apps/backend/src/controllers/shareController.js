import { getAppOrigin } from '../config/billing.js'
import { getPublicBarbershopSummary } from '../services/schedulingService.js'
import { bookingSharePage, genericSharePage } from '../services/sharePage.js'

function sendHtml(res, status, html) {
    return res.status(status)
        .set('Content-Type', 'text/html; charset=utf-8')
        .set('Cache-Control', 'public, max-age=300')
        .send(html)
}

// Public: link-preview bots only (nginx sends them here instead of the SPA).
export async function getBookingShareController(req, res) {
    const appOrigin = getAppOrigin()
    try {
        const barbershop = await getPublicBarbershopSummary(req.params.slug)
        return sendHtml(res, 200, bookingSharePage({ name: barbershop.name, slug: barbershop.slug, appOrigin }))
    } catch (error) {
        if (error.message === 'BARBERSHOP_NOT_FOUND') return sendHtml(res, 404, genericSharePage(appOrigin))
        // A preview must never fail: fall back to the generic NAVAL card.
        console.error('[share] booking preview failed', error.message)
        return sendHtml(res, 200, genericSharePage(appOrigin))
    }
}

export default { getBookingShareController }
