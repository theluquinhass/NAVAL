// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase.js', () => ({
    supabase: { auth: { signUp: vi.fn() } }
}))

const { supabase } = await import('../../lib/supabase.js')
const { default: Register } = await import('./index.jsx')

function submitRegister() {
    render(<MemoryRouter><Register /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Zé' } })
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'ze@barbearia.com' } })
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-forte-123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('Cadastro', () => {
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
