import { describe, expect, it } from 'vitest'
import { getAuthErrorMessage } from './authErrors.js'

function authError(message, extra = {}) {
    return Object.assign(new Error(message), { name: 'AuthApiError', status: 400, ...extra })
}

describe('getAuthErrorMessage', () => {
    it('traduz erros do Supabase Auth pelo código', () => {
        expect(getAuthErrorMessage(authError('Invalid login credentials', { code: 'invalid_credentials' }), 'Fallback'))
            .toBe('E-mail ou senha incorretos.')
        expect(getAuthErrorMessage(authError('Email not confirmed', { code: 'email_not_confirmed' }), 'Fallback'))
            .toMatch(/^Confirme seu e-mail/)
        expect(getAuthErrorMessage(authError('User already registered', { code: 'user_already_exists', status: 422 }), 'Fallback'))
            .toMatch(/^Já existe uma conta/)
        expect(getAuthErrorMessage(authError('Password should be at least 8 characters.', { code: 'weak_password', status: 422 }), 'Fallback'))
            .toMatch(/^Senha fraca/)
        expect(getAuthErrorMessage(authError('email rate limit exceeded', { code: 'over_email_send_rate_limit', status: 429 }), 'Fallback'))
            .toMatch(/^Muitas tentativas/)
    })

    it('usa a mensagem quando o código não vem (servidores antigos)', () => {
        expect(getAuthErrorMessage(authError('Invalid login credentials'), 'Fallback')).toBe('E-mail ou senha incorretos.')
        expect(getAuthErrorMessage(authError('User already registered'), 'Fallback')).toMatch(/^Já existe uma conta/)
        expect(getAuthErrorMessage(authError('Too many requests', { status: 429 }), 'Fallback')).toMatch(/^Muitas tentativas/)
    })

    it('mostra erro de conexão quando o Supabase não responde', () => {
        const offline = Object.assign(new Error('Failed to fetch'), { name: 'AuthRetryableFetchError', status: 0 })
        expect(getAuthErrorMessage(offline, 'Fallback')).toBe('Sem conexão com o servidor. Verifique a internet e tente novamente.')
    })

    it('nunca mostra texto em inglês desconhecido: cai no fallback', () => {
        expect(getAuthErrorMessage(authError('Something unexpected happened', { code: 'unexpected_failure', status: 500 }), 'Fallback'))
            .toBe('Fallback')
        expect(getAuthErrorMessage(null, 'Fallback')).toBe('Fallback')
    })
})
