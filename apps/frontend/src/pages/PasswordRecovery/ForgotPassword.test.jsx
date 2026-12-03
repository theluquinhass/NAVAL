// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase.js', () => ({
    supabase: { auth: { resetPasswordForEmail: vi.fn() } }
}))

const { supabase } = await import('../../lib/supabase.js')
const { default: ForgotPassword } = await import('./ForgotPassword.jsx')

async function requestLink(email = 'dono@barbearia.com') {
    render(<MemoryRouter><ForgotPassword /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('E-mail da conta'), { target: { value: email } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enviar link' })) })
}

afterEach(() => vi.clearAllMocks())

describe('Recuperar senha', () => {
    it('envia o link para a tela de nova senha e não revela se o e-mail existe', async () => {
        supabase.auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null })
        await requestLink(' Dono@Barbearia.com ')

        expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith('dono@barbearia.com', {
            redirectTo: `${window.location.origin}/redefinir-senha`
        })
        expect(screen.getByRole('status').textContent)
            .toBe('Se existir uma conta com dono@barbearia.com, você vai receber um link para criar uma nova senha. Confira também a caixa de spam.')
        expect(screen.queryByRole('button', { name: 'Enviar link' })).toBeNull()
    })

    it('explica quando há pedidos demais', async () => {
        const rateLimited = Object.assign(new Error('email rate limit exceeded'), { status: 429, code: 'over_email_send_rate_limit' })
        supabase.auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: rateLimited })
        await requestLink()

        expect(screen.getByRole('alert').textContent).toMatch(/tentativas|aguarde|minutos/i)
        expect(screen.getByRole('button', { name: 'Enviar link' })).toBeTruthy()
    })

    it('tem caminho de volta para o login', () => {
        render(<MemoryRouter><ForgotPassword /></MemoryRouter>)
        expect(screen.getByRole('link', { name: 'Voltar para o login' }).getAttribute('href')).toBe('/login')
    })
})
