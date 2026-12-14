import { deleteAccount, exportAccount } from '../services/accountService.js'
import { validateAccountDeletion } from '../validation/accountValidation.js'

function handleAccountError(error, res, fallback) {
    // Asaas down, refusing or timing out: nothing was deleted, retrying is safe.
    if (['BILLING_NOT_CONFIGURED', 'ASAAS_REQUEST_FAILED', 'ASAAS_UNAVAILABLE'].includes(error.message)) {
        console.error(`[account] ${error.message}`, error.cause?.status ?? '')
        return res.status(503).json({
            error: 'Não foi possível cancelar a cobrança da assinatura agora. Nada foi excluído; tente de novo em alguns minutos.',
            code: 'BILLING_STOP_FAILED'
        })
    }
    console.error(`[account] ${error.message}`, error.cause?.code ?? '', error.cause?.message ?? '')
    return res.status(500).json({ error: fallback, code: 'ACCOUNT_ACTION_FAILED' })
}

export async function getAccountExportController(req, res) {
    try {
        const data = await exportAccount(req.accessToken)
        return res.status(200).json({ export: data })
    } catch (error) {
        return handleAccountError(error, res, 'Não foi possível exportar os seus dados.')
    }
}

export async function deleteAccountController(req, res) {
    const validation = validateAccountDeletion(req.body)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })

    try {
        await deleteAccount(req.accessToken, req.user.id)
        return res.status(204).end()
    } catch (error) {
        return handleAccountError(error, res, 'Não foi possível excluir a conta.')
    }
}
