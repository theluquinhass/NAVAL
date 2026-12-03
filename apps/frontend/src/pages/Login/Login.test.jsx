// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase.js', () => ({
    supabase: { auth: { signInWithPassword: vi.fn() } }
}))

const { supabase } = await import('../../lib/supabase.js')
const { default: Login } = await import('./index.jsx')

function submitLogin() {
    render(<MemoryRouter><Login /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'dono@barbearia.com' } })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-errada' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('Login', () => {
    it('traduz credenciais inválidas do Supabase para pt-BR', async () => {
        const authError = Object.assign(new Error('Invalid login credentials'), { status: 400, code: 'invalid_credentials' })
        supabase.auth.signInWithPassword.mockResolvedValue({ data: {}, error: authError })
        submitLogin()

        expect((await screen.findByRole('alert')).textContent).toBe('E-mail ou senha incorretos.')
    })

    it('mostra o fallback para erros desconhecidos em vez do texto em inglês', async () => {
        supabase.auth.signInWithPassword.mockRejectedValue(new Error('Unexpected token < in JSON'))
        submitLogin()

        expect((await screen.findByRole('alert')).textContent).toBe('Não foi possível entrar. Tente novamente.')
    })

    it('leva para a recuperação de senha', () => {
        render(<MemoryRouter><Login /></MemoryRouter>)
        expect(screen.getByRole('link', { name: 'Esqueci minha senha' }).getAttribute('href')).toBe('/recuperar-senha')
    })
})
