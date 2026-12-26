import { createUserClient } from '../config/supabase.js'
import { clearBillingAccessCache } from '../services/billingAccessService.js'
import createProfileService, { updateProfileForUser } from '../services/barbershopService.js'
import { validateProfilePayload, validateProfileUpdatePayload } from '../validation/profileValidation.js'

// barbershops has two unique keys: slug and user_id (one shop per owner).
function isOwnerAlreadyRegistered(cause) {
    const text = `${cause?.message ?? ''} ${cause?.details ?? ''}`
    return text.includes('barbershops_user_id_key') || text.includes('(user_id)')
}

export async function createProfile(req, res) {
    const { payload: validatedPayload, error: validationError } = validateProfilePayload({
        ...req.body,
        slug: req.body?.slug || req.body?.name
    })
    if (validationError) return res.status(400).json({ error: validationError, code: 'VALIDATION_ERROR' })

    try {
        const payload = {
            barber_name: validatedPayload.barberName,
            name: validatedPayload.name,
            slug: validatedPayload.slug,
            phone: validatedPayload.phone,
            sells_products: validatedPayload.sellsProducts,
            user_id: req.user.id
        }

        const data = await createProfileService(payload, req.accessToken)
        // The new barbershop starts on a free trial: drop a cached "no barbershop yet".
        clearBillingAccessCache(req.user.id)
        return res.status(201).json({
            profile: data
        })
    } catch (error) {
        if (error.cause?.code === '23505' && isOwnerAlreadyRegistered(error.cause)) {
            return res.status(409).json({
                error: 'Sua barbearia já está cadastrada. Abra o painel para continuar.',
                code: 'PROFILE_ALREADY_EXISTS'
            })
        }
        if (error.cause?.code === '23505') {
            return res.status(409).json({ error: 'Este endereço de perfil já está em uso.', code: 'PROFILE_SLUG_CONFLICT' })
        }
        // Never echo database messages to clients: they can leak schema details.
        console.error('[barbershop] createProfile failed', error.cause?.code ?? '')
        return res.status(500).json({
            error: 'Não foi possível criar o perfil.',
            code: 'PROFILE_CREATE_FAILED'
        })
    }
}

export async function updateProfile(req, res) {
    const { payload, error: validationError } = validateProfileUpdatePayload(req.body)
    if (validationError) return res.status(400).json({ error: validationError, code: 'VALIDATION_ERROR' })

    try {
        const profile = await updateProfileForUser(createUserClient(req.accessToken), req.user.id, payload)
        return res.status(200).json({ profile })
    } catch (updateError) {
        if (updateError.message === 'BARBERSHOP_NOT_FOUND') {
            return res.status(404).json({ error: 'Perfil não encontrado.', code: 'BARBERSHOP_NOT_FOUND' })
        }
        if (updateError.cause?.code === '23505') {
            return res.status(409).json({ error: 'Este endereço de perfil já está em uso.', code: 'PROFILE_SLUG_CONFLICT' })
        }
        console.error('[barbershop] updateProfile failed', updateError?.code ?? '')
        return res.status(500).json({ error: 'Não foi possível atualizar o perfil.', code: 'PROFILE_UPDATE_FAILED' })
    }
}

export default {
    createProfile,
    updateProfile
}
