import { isUuid } from '../validation/shared.js'
import { listBarbershops, getBarbershopDetail, listBillingEvents, patchBillingStatus } from '../services/adminStore.js'
import { clearBillingAccessCache } from '../services/billingAccessService.js'

const ALLOWED_ADMIN_STATUSES = new Set(['active', 'past_due', 'canceled', 'exempt'])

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
        if (!barbershop) {
            return res.status(404).json({ error: 'Barbearia não encontrada.', code: 'BARBERSHOP_NOT_FOUND' })
        }

        const subscription = barbershop.billing_subscriptions
        const events = subscription?.asaas_subscription_id
            ? await listBillingEvents(subscription.asaas_subscription_id)
            : []

        return res.status(200).json({ barbershop, events })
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

        const barbershop = await getBarbershopDetail(id)
        if (!barbershop) {
            return res.status(404).json({ error: 'Barbearia não encontrada.', code: 'BARBERSHOP_NOT_FOUND' })
        }

        const subscription = barbershop.billing_subscriptions
        const events = subscription?.asaas_subscription_id
            ? await listBillingEvents(subscription.asaas_subscription_id)
            : []

        return res.status(200).json({ barbershop, events })
    } catch (error) {
        if (error.message === 'BARBERSHOP_NOT_FOUND') {
            return res.status(404).json({ error: 'Barbearia não encontrada.', code: 'BARBERSHOP_NOT_FOUND' })
        }
        console.error('[admin] updateBillingStatus failed', error.message)
        return res.status(500).json({ error: 'Erro ao alterar status da assinatura.', code: 'ADMIN_WRITE_FAILED' })
    }
}
