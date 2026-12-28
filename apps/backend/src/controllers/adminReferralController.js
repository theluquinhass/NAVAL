import { isUuid, rejectExtraFields, validateRequiredText } from '../validation/shared.js'
import { createReferralLink, getReferralLink, listReferralLinks, setReferralLinkActive } from '../services/referralStore.js'

const MAX_NAME_LENGTH = 80
const NOT_FOUND = { error: 'Link de indicação não encontrado.', code: 'REFERRAL_NOT_FOUND' }
const INVALID_ID = { error: 'ID inválido.', code: 'INVALID_ID' }
const CREATE_FIELDS = new Set(['name'])
const UPDATE_FIELDS = new Set(['active'])

function invalid(res, error) {
    return res.status(400).json({ error, code: 'VALIDATION_ERROR' })
}

function fail(res, error, message) {
    console.error('[admin] referral failed', error.message, error.cause?.message ?? '')
    const code = error.message === 'REFERRAL_WRITE_FAILED' ? 'ADMIN_WRITE_FAILED' : 'ADMIN_READ_FAILED'
    return res.status(500).json({ error: message, code })
}

export async function handleListReferrals(req, res) {
    try {
        return res.status(200).json({ links: await listReferralLinks() })
    } catch (error) {
        return fail(res, error, 'Erro ao listar os links de indicação.')
    }
}

export async function handleCreateReferral(req, res) {
    const extra = rejectExtraFields(req.body, CREATE_FIELDS)
    if (extra) return invalid(res, extra)
    const { text: name, error: nameError } = validateRequiredText(req.body.name, 'nome', MAX_NAME_LENGTH)
    if (nameError) return invalid(res, nameError)
    try {
        return res.status(201).json({ link: await createReferralLink(name) })
    } catch (error) {
        return fail(res, error, 'Erro ao criar o link de indicação.')
    }
}

export async function handleGetReferral(req, res) {
    if (!isUuid(req.params.id)) return res.status(400).json(INVALID_ID)
    try {
        const detail = await getReferralLink(req.params.id)
        return detail ? res.status(200).json(detail) : res.status(404).json(NOT_FOUND)
    } catch (error) {
        return fail(res, error, 'Erro ao buscar o link de indicação.')
    }
}

export async function handleUpdateReferral(req, res) {
    if (!isUuid(req.params.id)) return res.status(400).json(INVALID_ID)
    const extra = rejectExtraFields(req.body, UPDATE_FIELDS)
    if (extra) return invalid(res, extra)
    if (typeof req.body.active !== 'boolean') return invalid(res, 'Informe se o link fica ativo.')
    try {
        const link = await setReferralLinkActive(req.params.id, req.body.active)
        return link ? res.status(200).json({ link }) : res.status(404).json(NOT_FOUND)
    } catch (error) {
        return fail(res, error, 'Erro ao alterar o link de indicação.')
    }
}
