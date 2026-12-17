import { isUuid } from '../validation/shared.js'
import { listBarbershops, getBarbershopDetail, listBillingEvents, listAdminEvents, removeBookingImage } from '../services/adminStore.js'
import { changeBillingStatus } from '../services/adminStatusChange.js'
import { grantFreeDays } from '../services/adminFreeDays.js'
import { MAX_FREE_DAYS, MIN_FREE_DAYS } from '../services/billingRules.js'
import { isBookingImageKind } from '../validation/bookingPageValidation.js'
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

// Re-reads the barbershop after an admin write and answers like GET. The write
// already succeeded: a failed re-read must not look like a failed write (the
// admin would repeat it), so it answers 200 asking for a page reload.
async function respondWithDetail(res, id, extra = {}) {
    try {
        const barbershop = await getBarbershopDetail(id)
        if (!barbershop) return res.status(404).json(NOT_FOUND)
        return res.status(200).json({ barbershop, events: await eventsFor(barbershop), ...extra })
    } catch (error) {
        console.error('[admin] re-read after write failed', error.message)
        return res.status(200).json({ barbershop: null, events: null, reloadRequired: true, ...extra })
    }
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

export async function handleRemoveBookingImage(req, res) {
    const { id, kind } = req.params
    if (!isUuid(id) || !isBookingImageKind(kind)) {
        return res.status(400).json({ error: 'ID inválido.', code: 'INVALID_ID' })
    }
    try {
        await removeBookingImage(id, kind)
        return await respondWithDetail(res, id)
    } catch (error) {
        if (error.message === 'IMAGE_NOT_FOUND') {
            return res.status(404).json({ error: 'Esta foto já foi removida.', code: 'IMAGE_NOT_FOUND' })
        }
        console.error('[admin] removeBookingImage failed', error.message, error.cause?.message ?? '')
        return res.status(500).json({ error: 'Erro ao remover a foto.', code: 'ADMIN_WRITE_FAILED' })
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
        const { canceledCharges } = await changeBillingStatus(id, status)
        // The owner's access is cached for a few seconds: apply the override now.
        clearBillingAccessCache()
        return await respondWithDetail(res, id, { canceledCharges })
    } catch (error) {
        if (error.message === 'BARBERSHOP_NOT_FOUND') return res.status(404).json(NOT_FOUND)
        const known = STATUS_ERRORS[error.message]
        if (known) {
            if (known[0] >= 500) console.error('[admin] updateBillingStatus failed', error.message, error.cause?.message ?? '', error.cause?.cause?.message ?? '')
            return res.status(known[0]).json({ error: known[1], code: error.message })
        }
        console.error('[admin] updateBillingStatus failed', error.message)
        return res.status(500).json({ error: 'Erro ao alterar status da assinatura.', code: 'ADMIN_WRITE_FAILED' })
    }
}

const STATUS_ERRORS = {
    ADMIN_BILLING_IN_PROGRESS: [409, 'Já há uma mudança de cobrança em andamento para esta barbearia. Aguarde.'],
    ADMIN_STATUS_ROW_CHANGED: [409, 'A assinatura mudou enquanto o status era aplicado (por exemplo, um pagamento chegou). Nada foi alterado; atualize a página e tente de novo.'],
    BILLING_NOT_CONFIGURED: [503, 'A cobrança (Asaas) não está configurada neste servidor.'],
    ADMIN_ACTIVE_ASAAS_FAILED: [502, 'O Asaas não confirmou o cancelamento das cobranças vencidas. Nada foi alterado; tente de novo.'],
    ADMIN_ACTIVE_ASAAS_PARTIAL: [500, 'Só parte das cobranças vencidas foi cancelada no Asaas e o status não mudou. Confira no Asaas antes de tentar de novo.'],
    ADMIN_STOP_ASAAS_FAILED: [502, 'O Asaas não confirmou o cancelamento da assinatura. Nada foi alterado; tente de novo.'],
    ADMIN_STATUS_SAVE_FAILED: [500, 'O Asaas já foi atualizado, mas o NAVAL não conseguiu salvar o novo status. Tente de novo: o Asaas não será alterado duas vezes.'],
    ADMIN_ACTIVE_PARTIAL: [500, 'As cobranças vencidas foram canceladas no Asaas, mas a assinatura mudou enquanto isso (por exemplo, um pagamento chegou) e o status não foi salvo. Atualize a página e confira antes de tentar de novo.']
}

const FREE_DAYS_ERRORS = {
    FREE_DAYS_NOT_ALLOWED: [409, 'Dias grátis não se aplicam a barbearia isenta ou com pagamento em atraso.'],
    FREE_DAYS_CARD_LINKED: [409, 'O dono já tinha cadastrado o cartão e a assinatura acabou de ser ligada. Atualize a página e dê os dias de novo: a cobrança do cartão também será adiada.'],
    FREE_DAYS_CHECKOUT_OPEN: [409, 'O dono está cadastrando o cartão no Asaas agora. Tente de novo depois que o cadastro terminar.'],
    FREE_DAYS_OVERDUE: [409, 'Esta barbearia tem uma cobrança vencida no Asaas. Ela precisa ser paga antes de dar dias grátis.'],
    FREE_DAYS_ALREADY_PAID: [409, 'O Asaas já recebeu um pagamento desta assinatura. Atualize a página: o status deve mudar em instantes.'],
    FREE_DAYS_ROW_CHANGED: [409, 'A assinatura mudou enquanto os dias eram aplicados (por exemplo, um pagamento chegou). Nada foi alterado; atualize a página e tente de novo.'],
    ADMIN_BILLING_IN_PROGRESS: [409, 'Já há uma mudança de cobrança em andamento para esta barbearia. Aguarde.'],
    BILLING_NOT_CONFIGURED: [503, 'A cobrança (Asaas) não está configurada neste servidor.'],
    FREE_DAYS_ASAAS_FAILED: [502, 'O Asaas não confirmou a mudança na cobrança. Nada foi alterado; tente de novo.'],
    FREE_DAYS_ASAAS_PARTIAL: [500, 'O Asaas mudou só parte das cobranças e não foi possível desfazer. Confira a assinatura no Asaas antes de tentar de novo.'],
    ADMIN_FREE_DAYS_PARTIAL: [500, 'A cobrança mudou no Asaas, mas o NAVAL não salvou o novo prazo. Confira no Asaas antes de tentar de novo.']
}

export async function handleGrantFreeDays(req, res) {
    const { id } = req.params
    if (!isUuid(id)) {
        return res.status(400).json({ error: 'ID inválido.', code: 'INVALID_ID' })
    }

    const { days } = req.body ?? {}
    if (!Number.isInteger(days) || days < MIN_FREE_DAYS || days > MAX_FREE_DAYS) {
        return res.status(400).json({
            error: `Informe de ${MIN_FREE_DAYS} a ${MAX_FREE_DAYS} dias grátis.`,
            code: 'INVALID_FREE_DAYS'
        })
    }

    try {
        await grantFreeDays(id, days)
        clearBillingAccessCache()
        return await respondWithDetail(res, id)
    } catch (error) {
        if (error.message === 'BARBERSHOP_NOT_FOUND') return res.status(404).json(NOT_FOUND)
        const known = FREE_DAYS_ERRORS[error.message]
        if (known) {
            if (known[0] >= 500) console.error('[admin] grantFreeDays failed', error.message, error.cause?.message ?? '', error.cause?.cause?.message ?? '')
            return res.status(known[0]).json({ error: known[1], code: error.message })
        }
        console.error('[admin] grantFreeDays failed', error.message)
        return res.status(500).json({ error: 'Erro ao dar os dias grátis.', code: 'ADMIN_WRITE_FAILED' })
    }
}
