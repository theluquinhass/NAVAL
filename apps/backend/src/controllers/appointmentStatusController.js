import { updateAppointmentStatus } from '../services/appointmentStatusService.js'
import { validateAppointmentStatusPayload } from '../validation/returnReminderValidation.js'
import { isUuid } from '../validation/shared.js'

const ERRORS = {
    APPOINTMENT_NOT_FOUND: [404, 'Agendamento não encontrado.'],
    BARBERSHOP_NOT_FOUND: [404, 'Perfil da barbearia não encontrado.'],
    APPOINTMENT_NOT_STARTED: [400, 'Só é possível marcar falta depois do horário do agendamento.'],
    APPOINTMENT_CANCELLED: [409, 'Agendamentos cancelados não podem ser marcados como falta.'],
    APPOINTMENT_ALREADY_STARTED: [409, 'Esse horário já começou. Use "Marcar falta" se o cliente não veio.'],
    APPOINTMENT_HAS_PAYMENT: [409, 'Este agendamento tem pagamento registrado. Estorne o pagamento no Financeiro antes de cancelar.'],
    SLOT_TAKEN: [409, 'Esse horário já foi ocupado por outro agendamento.'],
    SLOT_BLOCKED: [409, 'Esse horário está bloqueado na sua agenda. Remova o bloqueio para trazer o cliente de volta.']
}

export async function patchAppointmentStatusController(req, res) {
    if (!isUuid(req.params.id)) {
        return res.status(400).json({ error: 'Identificador de agendamento inválido.', code: 'INVALID_ID' })
    }
    const validation = validateAppointmentStatusPayload(req.body)
    if (validation.error) return res.status(400).json({ error: validation.error, code: 'VALIDATION_ERROR' })

    try {
        const appointment = await updateAppointmentStatus(req.accessToken, req.user.id, req.params.id, validation.status)
        return res.status(200).json({ appointment })
    } catch (error) {
        const known = ERRORS[error.message]
        if (known) return res.status(known[0]).json({ error: known[1], code: error.message })
        console.error(`[appointment-status] ${error.message}`, error.cause?.code ?? '', error.cause?.message ?? '')
        return res.status(500).json({ error: 'Não foi possível atualizar o agendamento.', code: 'APPOINTMENT_STATUS_FAILED' })
    }
}

export default { patchAppointmentStatusController }
