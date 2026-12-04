import {
    createCustomer as createCustomerRecord,
    eraseCustomer,
    getCustomer as getCustomerRecord,
    getCustomerAppointments,
    updateCustomer as updateCustomerRecord
} from '../services/customerService.js'
import {
    getCustomerReturnInfo,
    listCustomersWithReturnStatus,
    recordReminder,
    setCustomerOptOut
} from '../services/returnReminderService.js'
import {
    validateCustomerId,
    validateCustomerPayload,
    validateCustomerSearch
} from '../validation/customerValidation.js'
import {
    validateOptOutPayload,
    validateReminderPayload,
    validateReturnStatusFilter
} from '../validation/returnReminderValidation.js'
import { validatePagination } from '../validation/shared.js'

function handleCustomerError(error, res, action) {
    if (error.message === 'BARBERSHOP_NOT_FOUND') {
        return res.status(404).json({ error: 'Perfil da barbearia não encontrado.', code: 'BARBERSHOP_NOT_FOUND' })
    }
    if (error.message === 'CUSTOMER_NOT_FOUND') {
        return res.status(404).json({ error: 'Cliente não encontrado.', code: 'CUSTOMER_NOT_FOUND' })
    }
    if (error.message === 'CUSTOMER_DUPLICATE') {
        return res.status(409).json({ error: 'Já existe um cliente com esse telefone nesta barbearia.', code: 'CUSTOMER_DUPLICATE' })
    }
    if (error.message === 'REMINDER_KEY_CONFLICT') {
        return res.status(409).json({ error: 'Este aviso já foi registrado para outro cliente. Abra o envio novamente.', code: 'REMINDER_KEY_CONFLICT' })
    }

    console.error(`[customers] ${error.message}`, error.cause?.code ?? '', error.cause?.message ?? '')
    return res.status(500).json({ error: `Não foi possível ${action} os clientes.`, code: 'CUSTOMER_ACTION_FAILED' })
}

function validationError(res, error) {
    return res.status(400).json({ error, code: 'VALIDATION_ERROR' })
}

function invalidCustomerId(res) {
    return validationError(res, 'Identificador de cliente inválido.')
}

export async function getCustomersController(req, res) {
    const searchValidation = validateCustomerSearch(req.query.search)
    if (searchValidation.error) return validationError(res, searchValidation.error)
    const paginationValidation = validatePagination(req.query)
    if (paginationValidation.error) return validationError(res, paginationValidation.error)
    const filterValidation = validateReturnStatusFilter(req.query.returnStatus)
    if (filterValidation.error) return validationError(res, filterValidation.error)

    try {
        const result = await listCustomersWithReturnStatus(req.accessToken, req.user.id, {
            search: searchValidation.search,
            pagination: paginationValidation.pagination,
            returnStatus: filterValidation.returnStatus
        })
        res.setHeader('X-Total-Count', String(result.total))
        return res.status(200).json({ customers: result.rows, dueCount: result.dueCount })
    } catch (error) {
        return handleCustomerError(error, res, 'buscar')
    }
}

export async function postCustomerController(req, res) {
    const validation = validateCustomerPayload(req.body)
    if (validation.error) return validationError(res, validation.error)

    try {
        const customer = await createCustomerRecord(req.accessToken, req.user.id, validation.payload)
        return res.status(201).json({ customer })
    } catch (error) {
        return handleCustomerError(error, res, 'cadastrar')
    }
}

export async function putCustomerController(req, res) {
    if (!validateCustomerId(req.params.id)) return invalidCustomerId(res)
    const validation = validateCustomerPayload(req.body)
    if (validation.error) return validationError(res, validation.error)

    try {
        const customer = await updateCustomerRecord(req.accessToken, req.user.id, req.params.id, validation.payload)
        return res.status(200).json({ customer })
    } catch (error) {
        return handleCustomerError(error, res, 'atualizar')
    }
}

export async function getCustomerDetailsController(req, res) {
    if (!validateCustomerId(req.params.id)) return invalidCustomerId(res)

    try {
        const [customer, appointments, returnInfo] = await Promise.all([
            getCustomerRecord(req.accessToken, req.user.id, req.params.id),
            getCustomerAppointments(req.accessToken, req.user.id, req.params.id),
            getCustomerReturnInfo(req.accessToken, req.user.id, req.params.id)
        ])
        // When the customer asked to stop reminders: shown as proof in the panel.
        const { reminders_opt_out_at: remindersOptOutAt = null, ...customerData } = customer
        return res.status(200).json({ customer: customerData, appointments, returnInfo: { ...returnInfo, remindersOptOutAt } })
    } catch (error) {
        return handleCustomerError(error, res, 'buscar')
    }
}

export async function patchCustomerController(req, res) {
    if (!validateCustomerId(req.params.id)) return invalidCustomerId(res)
    const validation = validateOptOutPayload(req.body)
    if (validation.error) return validationError(res, validation.error)

    try {
        const customer = await setCustomerOptOut(
            req.accessToken, req.user.id, req.params.id, validation.payload.remindersOptOut
        )
        return res.status(200).json({ customer })
    } catch (error) {
        return handleCustomerError(error, res, 'atualizar')
    }
}

export async function postCustomerReminderController(req, res) {
    if (!validateCustomerId(req.params.id)) return invalidCustomerId(res)
    const validation = validateReminderPayload(req.body)
    if (validation.error) return validationError(res, validation.error)

    try {
        const { reminder, replayed } = await recordReminder(
            req.accessToken, req.user.id, req.params.id, validation.payload
        )
        return res.status(replayed ? 200 : 201).json({ reminder })
    } catch (error) {
        return handleCustomerError(error, res, 'registrar o aviso de')
    }
}

export async function deleteCustomerController(req, res) {
    if (!validateCustomerId(req.params.id)) return invalidCustomerId(res)

    try {
        await eraseCustomer(req.accessToken, req.params.id)
        return res.status(204).end()
    } catch (error) {
        return handleCustomerError(error, res, 'excluir')
    }
}

export default {
    deleteCustomerController,
    getCustomersController,
    postCustomerController,
    putCustomerController,
    getCustomerDetailsController,
    patchCustomerController,
    postCustomerReminderController
}
