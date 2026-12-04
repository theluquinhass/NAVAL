import { getAcceptanceStatus, recordAcceptances, requiredVersions } from '../services/legalService.js'
import { validateAcceptances } from '../validation/legalValidation.js'

function failed(res, error) {
    console.error(`[legal] ${error.message}`, error.cause?.code ?? '', error.cause?.message ?? '')
    return res.status(500).json({ error: 'Não foi possível consultar os termos aceitos.', code: 'LEGAL_ACTION_FAILED' })
}

// Public: the signup page shows which documents apply.
export function getLegalVersionsController(req, res) {
    return res.status(200).json({ versions: requiredVersions() })
}

export async function getAcceptancesController(req, res) {
    try {
        return res.status(200).json(await getAcceptanceStatus(req.accessToken, req.user.id))
    } catch (error) {
        return failed(res, error)
    }
}

export async function postAcceptancesController(req, res) {
    const validation = validateAcceptances(req.body, requiredVersions())
    if (validation.error) {
        return res.status(validation.code ? 409 : 400).json({ error: validation.error, code: validation.code ?? 'VALIDATION_ERROR' })
    }
    try {
        const status = await recordAcceptances(req.accessToken, req.user.id, validation.documents, {
            ip: req.ip,
            userAgent: req.get('user-agent')
        })
        return res.status(201).json(status)
    } catch (error) {
        return failed(res, error)
    }
}
