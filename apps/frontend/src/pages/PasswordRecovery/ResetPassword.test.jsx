// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../contexts/authContext.js'

vi.mock('../../lib/supabase.js', () => ({
    supabase: { auth: { updateUser: vi.fn() } }
}))

const { supabase } = await import('../../lib/supabase.js')
const { default: ResetPassword } = await import('./ResetPassword.jsx')

function renderReset(user = { id: 'u1', email: 'dono@barbearia.com' }) {
    render(
        <AuthContext.Provider value={{ user, session: user ? {} : null, loading: false }}>
            <MemoryRouter initialEntries={['/redefinir-senha']}>
                <Routes>
                    <Route path="/redefinir-senha" element={<ResetPassword />} />
                    <Route path="/dashboard" element={<p>Painel</p>} />
                </Routes>
            </MemoryRouter>
        </AuthContext.Provider>
    )
}

function fill(password, confirmation) {
    fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: password } })
    fireEvent.change(screen.getByLabelText('Confirmar nova senha'), { target: { value: confirmation } })
}

afterEach(() => vi.clearAllMocks())

describe('Redefinir senha', () => {
    it('grava a nova senha e abre o painel', async () => {
        supabase.auth.updateUser.mockResolvedValue({ data: {}, error: null })
        renderReset()

        expect(screen.getByText(/dono@barbearia.com/)).toBeTruthy()
        fill('novaSenha123', 'novaSenha123')
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' })) })

        expect(supabase.auth.updateUser).toHaveBeenCalledWith({ password: 'novaSenha123' })
        expect(await screen.findByText('Painel')).toBeTruthy()
    })

    it('não envia quando as senhas não conferem', () => {
        renderReset()

        fill('novaSenha123', 'outraSenha123')
        fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }))

        expect(screen.getByRole('alert').textContent).toBe('As senhas não conferem. Digite a mesma senha nos dois campos.')
        expect(screen.getByLabelText('Confirmar nova senha').getAttribute('aria-invalid')).toBe('true')
        expect(supabase.auth.updateUser).not.toHaveBeenCalled()
    })

    it('traduz a recusa do Supabase (ex.: senha igual à anterior)', async () => {
        const samePassword = Object.assign(new Error('New password should be different'), { status: 422, code: 'same_password' })
        supabase.auth.updateUser.mockResolvedValue({ data: {}, error: samePassword })
        renderReset()

        fill('novaSenha123', 'novaSenha123')
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' })) })

        expect(screen.getByRole('alert').textContent).toBe('A nova senha deve ser diferente da atual.')
    })

    it('sem sessão de recuperação avisa que o link expirou e oferece pedir outro', () => {
        renderReset(null)

        expect(screen.getByRole('heading', { name: 'Link inválido ou expirado' })).toBeTruthy()
        expect(screen.getByRole('link', { name: 'Pedir um novo link' }).getAttribute('href')).toBe('/recuperar-senha')
        expect(screen.queryByLabelText('Nova senha')).toBeNull()
    })
})
