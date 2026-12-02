import { isUuid } from '../validation/shared.js'
import { listBarbershops, getBarbershopDetail, listBillingEvents, listAdminEvents, patchBillingStatus, grantTrial } from '../services/adminStore.js'
import { MAX_TRIAL_DAYS, MIN_TRIAL_DAYS } from '../services/billingRules.js'
import { clearBillingAccessCache } from '../services/billingAccessService.js'

const ALLOWED_ADMIN_STATUSES = new Set(['active', 'past_due', 'canceled', 'exempt'])
const NOT_FOUND = { error: 'Barbearia não encontrada.', code: 'BARBERSHOP_NOT_FOUND' }
const EVENTS_LIMIT = 50

// Asaas events of the subscription plus the admin audit rows of the barbershop,
// newest first and without duplicates (an audit row can match both).
async function eventsFor(barbershop) {
    const subscriptionId = barbershop.billing_subscriptions?.asaas_subscription_id
    const [asaasEvents, adminEvents] = await Promise.all([
        subscriptionId ? listBillingEvents(subscriptionId) : [],
        listAdminEvents(barbershop.id)
    ])
    const byId = new Map([...asaasEvents, ...adminEvents].map((event) => [event.id, event]))
    return [...byId.values()]
        .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
        .slice(0, EVENTS_LIMIT)
}

// Re-reads the barbershop after an admin write and answers like GET.
async function respondWithDetail(res, id) {
    const barbershop = await getBarbershopDetail(id)
    if (!barbershop) return res.status(404).json(NOT_FOUND)
    return res.status(200).json({ barbershop, events: await eventsFor(barbershop) })
}

export async function handleListBarbershops(req, res) {
    try {
        const barbershops = await listBarbershops()
        return res.status(200).json({ barbershops })
    } catch (error) {
        console.error('[admin] listBarbershops failed', error.message)
        return res.status(500).json({ error: 'Erro ao listar barbearias.', code: 'ADMIN_READ_FAILED' })
    }
}

export async function handleGetBarbershop(req, res) {
    const { id } = req.params
    if (!isUuid(id)) {
        return res.status(400).json({ error: 'ID inválido.', code: 'INVALID_ID' })
    }

    try {
        const barbershop = await getBarbershopDetail(id)
        if (!barbershop) return res.status(404).json(NOT_FOUND)
        return res.status(200).json({ barbershop, events: await eventsFor(barbershop) })
    } catch (error) {
        console.error('[admin] getBarbershop failed', error.message)
        return res.status(500).json({ error: 'Erro ao buscar barbearia.', code: 'ADMIN_READ_FAILED' })
    }
}

export async function handleUpdateBillingStatus(req, res) {
    const { id } = req.params
    if (!isUuid(id)) {
        return res.status(400).json({ error: 'ID inválido.', code: 'INVALID_ID' })
    }

    const { status } = req.body ?? {}
    if (!status || !ALLOWED_ADMIN_STATUSES.has(status)) {
        return res.status(400).json({
            error: 'Status inválido. Use: active, past_due, canceled ou exempt.',
            code: 'INVALID_STATUS'
        })
    }

    try {
        await patchBillingStatus(id, status)
        // The owner's access is cached for a few seconds: apply the override now.
        clearBillingAccessCache()
        return await respondWithDetail(res, id)
    } catch (error) {
        if (error.message === 'BARBERSHOP_NOT_FOUND') return res.status(404).json(NOT_FOUND)
        console.error('[admin] updateBillingStatus failed', error.message)
        return res.status(500).json({ error: 'Erro ao alterar status da assinatura.', code: 'ADMIN_WRITE_FAILED' })
    }
}

export async function handleGrantTrial(req, res) {
    const { id } = req.params
    if (!isUuid(id)) {
        return res.status(400).json({ error: 'ID inválido.', code: 'INVALID_ID' })
    }

    const { days } = req.body ?? {}
    if (!Number.isInteger(days) || days < MIN_TRIAL_DAYS || days > MAX_TRIAL_DAYS) {
        return res.status(400).json({
            error: `Informe um teste de ${MIN_TRIAL_DAYS} a ${MAX_TRIAL_DAYS} dias.`,
            code: 'INVALID_TRIAL_DAYS'
        })
    }

    try {
        await grantTrial(id, days)
        clearBillingAccessCache()
        return await respondWithDetail(res, id)
    } catch (error) {
        if (error.message === 'BARBERSHOP_NOT_FOUND') return res.status(404).json(NOT_FOUND)
        if (error.message === 'TRIAL_NOT_ALLOWED') {
            return res.status(409).json({
                error: 'Esta barbearia já tem assinatura paga em andamento. Cancele a assinatura antes de dar um teste grátis.',
                code: 'TRIAL_NOT_ALLOWED'
            })
        }
        console.error('[admin] grantTrial failed', error.message)
        return res.status(500).json({ error: 'Erro ao liberar o teste grátis.', code: 'ADMIN_WRITE_FAILED' })
    }
}
