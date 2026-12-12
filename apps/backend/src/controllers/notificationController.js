import { getNotificationSettings, listNewPublicBookings, updateNotificationSettings } from '../services/notificationService.js'
import { validateNotificationSettings, validateSince } from '../validation/notificationValidation.js'
import { validatePushEndpoint, validatePushSubscription } from '../validation/pushValidation.js'
import { getPushPublicKey, removePushDevice, savePushDevice, sendTestPush } from '../services/pushService.js'
import { respondSubscriptionRequired } from '../middlewares/requireSubscription.js'

// The panel asks again every few seconds; a small overlap makes sure a
// booking saved at the boundary is not missed (the panel dedupes by id).
const OVERLAP_MS = 10_000
const MAX_LOOKBACK_MS = 24 * 60 * 60 * 1000

function handleError(error, res) {
    if (error.message === 'BARBERSHOP_NOT_FOUND') {
        return res.status(404).json({ error: 'Perfil da barbearia não encontrado.', code: 'BARBERSHOP_NOT_FOUND' })
    }
    console.error(`[notifications] ${error.message}`, error.cause?.code ?? '', error.cause?.message ?? '')
    return res.status(500).json({ error: 'Não foi possível carregar os avisos.', code: 'NOTIFICATIONS_FAILED' })
}

export async function getNotificationSettingsController(req, res) {
    try {
        return res.status(200).json({ settings: await getNotificationSettings(req.accessToken, req.user.id) })
    } catch (error) {
        return handleError(error, res)
    }
}

export async function putNotificationSettingsController(req, res) {
    const validation = validateNotificationSettings(req.body)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })
    try {
        const settings = await updateNotificationSettings(req.accessToken, req.user.id, validation.settings)
        return res.status(200).json({ settings })
    } catch (error) {
        return handleError(error, res)
    }
}

// First call (no "since") only returns the server time to start from.
export async function getNewBookingsController(req, res) {
    const validation = validateSince(req.query?.since)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })

    const now = new Date()
    const nowIso = now.toISOString()
    if (!validation.since) return res.status(200).json({ bookings: [], now: nowIso })

    const earliest = now.getTime() - MAX_LOOKBACK_MS
    const from = new Date(Math.max(Date.parse(validation.since) - OVERLAP_MS, earliest)).toISOString()
    try {
        const { bookings, hasMore } = await listNewPublicBookings(req.accessToken, req.user.id, from, nowIso)
        // A cut page resumes from its last booking, so the rest is not skipped.
        const resumeFrom = hasMore ? bookings[bookings.length - 1].createdAt : nowIso
        return res.status(200).json({ bookings, now: resumeFrom, hasMore })
    } catch (error) {
        return handleError(error, res)
    }
}

const PUSH_ERRORS = {
    PUSH_NOT_CONFIGURED: [503, 'As notificações no celular ainda não estão disponíveis.'],
    BARBERSHOP_NOT_FOUND: [404, 'Perfil da barbearia não encontrado.'],
    PUSH_DEVICE_NOT_FOUND: [404, 'Este aparelho não está com as notificações ativadas.'],
    PUSH_DEVICE_GONE: [410, 'O navegador desativou as notificações deste aparelho. Ative de novo.'],
    PUSH_SEND_FAILED: [502, 'O serviço de notificações do celular não respondeu. Tente de novo.']
}

function handlePushError(error, res) {
    if (error.message === 'SUBSCRIPTION_REQUIRED') return respondSubscriptionRequired(res)
    const known = PUSH_ERRORS[error.message]
    if (known) return res.status(known[0]).json({ error: known[1], code: error.message })
    console.error(`[push] ${error.message}`, error.cause?.code ?? error.cause?.status ?? '', error.cause?.message ?? '')
    return res.status(500).json({ error: 'Não foi possível atualizar as notificações do celular.', code: 'PUSH_FAILED' })
}

// The browser needs the server's public key to subscribe. null = push is off.
export function getPushPublicKeyController(req, res) {
    return res.status(200).json({ publicKey: getPushPublicKey() })
}

export async function postPushSubscriptionController(req, res) {
    const validation = validatePushSubscription(req.body)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })
    try {
        await savePushDevice(req.accessToken, validation.subscription, req.get?.('user-agent'))
        return res.status(204).end()
    } catch (error) {
        return handlePushError(error, res)
    }
}

export async function deletePushSubscriptionController(req, res) {
    const validation = validatePushEndpoint(req.body)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })
    try {
        await removePushDevice(req.accessToken, validation.endpoint)
        return res.status(204).end()
    } catch (error) {
        return handlePushError(error, res)
    }
}

export async function postPushTestController(req, res) {
    const validation = validatePushEndpoint(req.body)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })
    try {
        await sendTestPush(req.accessToken, validation.endpoint)
        return res.status(204).end()
    } catch (error) {
        return handlePushError(error, res)
    }
}

export default {
    getNotificationSettingsController,
    putNotificationSettingsController,
    getNewBookingsController,
    getPushPublicKeyController,
    postPushSubscriptionController,
    deletePushSubscriptionController,
    postPushTestController
}
