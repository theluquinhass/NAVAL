import { isUuid } from '../validation/shared.js'
import { listBarbershops, getBarbershopDetail, listBillingEvents } from '../services/adminStore.js'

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
