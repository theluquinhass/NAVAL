import { getErrorMessage } from './dashboard.js'

const PUSH_ERRORS = { 503: 'As notificações no celular ainda não estão disponíveis.', 410: 'O navegador desativou as notificações deste aparelho. Ative de novo.' }

export function pushErrorText(error, fallback) {
    if (error?.message === 'PUSH_DENIED') return 'Você não permitiu as notificações. Libere nas configurações do celular ou do navegador e tente de novo.'
    if (error?.message === 'PUSH_NOT_CONFIGURED') return PUSH_ERRORS[503]
    // Browser errors (DOMException) come in English: show our message instead.
    if (!error?.response) return fallback
    return getErrorMessage(error, fallback, PUSH_ERRORS)
}
