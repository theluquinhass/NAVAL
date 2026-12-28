// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase.js', () => ({
    supabase: { auth: { signUp: vi.fn() } }
}))

const { supabase } = await import('../../lib/supabase.js')
const { default: Register } = await import('./index.jsx')

function submitRegister({ password = 'senha-forte-123', confirmation = password, path = '/register' } = {}) {
    render(<MemoryRouter initialEntries={[path]}><Register /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Zé' } })
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ze@barbearia.com' } })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: password } })
    fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: confirmation } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('Cadastro', () => {
    it('não cria a conta quando a confirmação da senha é diferente', async () => {
        submitRegister({ password: 'senha-forte-123', confirmation: 'senha-forte-124' })

        expect((await screen.findByRole('alert')).textContent).toBe('As senhas não conferem. Digite a mesma senha nos dois campos.')
        expect(supabase.auth.signUp).not.toHaveBeenCalled()
        const confirmation = screen.getByLabelText('Confirmar senha')
        expect(confirmation.getAttribute('aria-invalid')).toBe('true')
        expect(document.activeElement).toBe(confirmation)
    })

    it('cria a conta quando as duas senhas são iguais', async () => {
        supabase.auth.signUp.mockResolvedValue({ data: {}, error: null })
        submitRegister()

        expect((await screen.findByRole('status')).textContent).toMatch(/^Cadastro realizado/)
        expect(supabase.auth.signUp).toHaveBeenCalledWith(expect.objectContaining({ email: 'ze@barbearia.com', password: 'senha-forte-123' }))
    })

    it('envia o código de indicação do link junto com a conta', async () => {
        supabase.auth.signUp.mockResolvedValue({ data: {}, error: null })
        submitRegister({ path: '/register?ref=joao-7k2m' })

        await screen.findByRole('status')
        expect(supabase.auth.signUp.mock.calls[0][0].options.data).toEqual({ name: 'Zé', referral_code: 'joao-7k2m' })
    })

    it('sem indicação, ou com código inválido, cadastra normalmente', async () => {
        supabase.auth.signUp.mockResolvedValue({ data: {}, error: null })
        submitRegister({ path: '/register?ref=%3Cx%3E' })

        await screen.findByRole('status')
        expect(supabase.auth.signUp.mock.calls[0][0].options.data).toEqual({ name: 'Zé' })
    })

    it('avisa em pt-BR quando o e-mail já tem conta', async () => {
        const authError = Object.assign(new Error('User already registered'), { status: 422, code: 'user_already_exists' })
        supabase.auth.signUp.mockResolvedValue({ data: {}, error: authError })
        submitRegister()

        expect((await screen.findByRole('alert')).textContent).toMatch(/^Já existe uma conta com este e-mail/)
    })

    it('avisa em pt-BR sobre o limite de envio de e-mails', async () => {
        const authError = Object.assign(new Error('email rate limit exceeded'), { status: 429, code: 'over_email_send_rate_limit' })
        supabase.auth.signUp.mockResolvedValue({ data: {}, error: authError })
        submitRegister()

        expect((await screen.findByRole('alert')).textContent).toMatch(/^Muitas tentativas/)
    })
})
