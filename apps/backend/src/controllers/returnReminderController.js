import {
    getReturnReminderSettings,
    updateReturnReminderSettings
} from '../services/returnReminderService.js'
import { validateReturnReminderSettings } from '../validation/returnReminderValidation.js'

function handleSettingsError(error, res) {
    if (error.message === 'BARBERSHOP_NOT_FOUND') {
        return res.status(404).json({ error: 'Perfil da barbearia não encontrado.', code: 'BARBERSHOP_NOT_FOUND' })
    }
    console.error(`[return-reminder] ${error.message}`, error.cause?.code ?? '', error.cause?.message ?? '')
    return res.status(500).json({ error: 'Não foi possível acessar as configurações do aviso de retorno.', code: 'RETURN_SETTINGS_FAILED' })
}

export async function getReturnReminderSettingsController(req, res) {
    try {
        const settings = await getReturnReminderSettings(req.accessToken, req.user.id)
        return res.status(200).json({ settings })
    } catch (error) {
        return handleSettingsError(error, res)
    }
}

export async function putReturnReminderSettingsController(req, res) {
    const validation = validateReturnReminderSettings(req.body)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })

    try {
        const settings = await updateReturnReminderSettings(req.accessToken, req.user.id, validation.settings)
        return res.status(200).json({ settings })
    } catch (error) {
        return handleSettingsError(error, res)
    }
}

export default {
    getReturnReminderSettingsController,
    putReturnReminderSettingsController
}
