import { NETWORK_ERROR_MESSAGE } from './dashboard.js'

// supabase-js (Supabase Auth) errors arrive in English. Map them to pt-BR by
// `code` first and by message as a fallback for older servers.

const RATE_LIMIT_MESSAGE = 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.'

const CODE_MESSAGES = {
    invalid_credentials: 'E-mail ou senha incorretos.',
    email_not_confirmed: 'Confirme seu e-mail antes de entrar. Procure a mensagem de confirmação na sua caixa de entrada.',
    user_already_exists: 'Já existe uma conta com este e-mail. Entre ou use outro e-mail.',
    email_exists: 'Já existe uma conta com este e-mail. Entre ou use outro e-mail.',
    weak_password: 'Senha fraca. Use pelo menos 8 caracteres, combinando letras e números.',
    email_address_invalid: 'Informe um e-mail válido.',
    validation_failed: 'Confira o e-mail e a senha informados.',
    same_password: 'A nova senha deve ser diferente da atual.',
    signup_disabled: 'Novos cadastros estão desativados no momento.',
    over_email_send_rate_limit: RATE_LIMIT_MESSAGE,
    over_request_rate_limit: RATE_LIMIT_MESSAGE
}

const MESSAGE_PATTERNS = [
    [/invalid login credentials/i, CODE_MESSAGES.invalid_credentials],
    [/email not confirmed/i, CODE_MESSAGES.email_not_confirmed],
    [/already (registered|exists)/i, CODE_MESSAGES.user_already_exists],
    [/password should|weak password/i, CODE_MESSAGES.weak_password],
    [/rate limit|too many requests/i, RATE_LIMIT_MESSAGE],
    [/failed to fetch|network ?error|load failed/i, NETWORK_ERROR_MESSAGE]
]

function isAuthNetworkError(error) {
    return error?.name === 'AuthRetryableFetchError' || error?.code === 'ERR_NETWORK'
}

export function getAuthErrorMessage(error, fallback) {
    if (!error) return fallback
    if (error.code && Object.hasOwn(CODE_MESSAGES, error.code)) return CODE_MESSAGES[error.code]
    if (error.status === 429) return RATE_LIMIT_MESSAGE
    if (isAuthNetworkError(error)) return NETWORK_ERROR_MESSAGE
    const message = typeof error.message === 'string' ? error.message : ''
    const match = MESSAGE_PATTERNS.find(([pattern]) => pattern.test(message))
    return match ? match[1] : fallback
}
