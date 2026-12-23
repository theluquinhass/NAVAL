// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../../contexts/authContext.js'
import { ProfileContext } from '../../contexts/profileContext.js'

vi.mock('../../lib/supabase.js', () => ({
    supabase: { auth: { signOut: vi.fn() } }
}))

const { supabase } = await import('../../lib/supabase.js')
const { default: Sidebar } = await import('./Sidebar.jsx')

function renderSidebar(user, { signOut = vi.fn().mockResolvedValue({ error: null }), onClose = () => {}, agendaBadge = 0, onInstall } = {}) {
    render(
        <AuthContext.Provider value={{ user, signOut }}>
            <ProfileContext.Provider value={{ profile: { name: 'Barbearia do Zé', slug: 'ze' } }}>
                <MemoryRouter initialEntries={['/dashboard']}>
                    <Routes>
                        <Route path='/dashboard' element={<Sidebar isMobile={false} isOpen={false} onClose={onClose} agendaBadge={agendaBadge} onInstall={onInstall} />} />
                        <Route path='/login' element={<p>Tela de login</p>} />
                    </Routes>
                </MemoryRouter>
            </ProfileContext.Provider>
        </AuthContext.Provider>
    )
    return { signOut }
}

afterEach(() => vi.clearAllMocks())

describe('Sidebar', () => {
    it('mostra Bloqueios logo abaixo de Horários, na parte de Barbearia', () => {
        renderSidebar({ id: 'u1', app_metadata: {} })
        const group = screen.getByRole('region', { name: 'Barbearia' })
        const labels = Array.from(group.querySelectorAll('a')).map((link) => link.textContent)
        expect(labels.indexOf('Bloqueios')).toBe(labels.indexOf('Horários') + 1)
        expect(screen.getByRole('link', { name: 'Bloqueios' }).getAttribute('href')).toBe('/dashboard/schedule-blocks')
    })

    it('mostra o link do painel admin só para administradores', () => {
        renderSidebar({ id: 'u1', app_metadata: { role: 'admin' } })
        expect(screen.getByRole('link', { name: 'Admin' }).getAttribute('href')).toBe('/admin/barbershops')
    })

    it('esconde o link do painel admin para donos de barbearia', () => {
        renderSidebar({ id: 'u2', app_metadata: {}, user_metadata: { role: 'admin' } })
        expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull()
    })

    it('oferece instalar o app só quando dá para instalar', () => {
        const onInstall = vi.fn()
        renderSidebar({ id: 'u1', app_metadata: {} }, { onInstall })
        fireEvent.click(screen.getByRole('button', { name: 'Instalar o app' }))
        expect(onInstall).toHaveBeenCalledTimes(1)
        cleanup()
        renderSidebar({ id: 'u1', app_metadata: {} })
        expect(screen.queryByRole('button', { name: 'Instalar o app' })).toBeNull()
    })

    it('sai da conta pelo menu lateral e vai para o login', async () => {
        const onClose = vi.fn()
        const { signOut } = renderSidebar({ id: 'u1', app_metadata: {} }, { onClose })

        fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }))

        expect(await screen.findByText('Tela de login')).toBeTruthy()
        expect(signOut).toHaveBeenCalledTimes(1)
        expect(onClose).toHaveBeenCalled()
        expect(supabase.auth.signOut).not.toHaveBeenCalled()
    })

    it('sem conexão com o login, encerra a sessão neste aparelho e sai mesmo assim', async () => {
        const signOut = vi.fn().mockResolvedValue({ error: new Error('Failed to fetch') })
        supabase.auth.signOut.mockResolvedValue({ error: null })
        renderSidebar({ id: 'u1', app_metadata: {} }, { signOut })

        fireEvent.click(screen.getByRole('button', { name: 'Sair da conta' }))

        expect(await screen.findByText('Tela de login')).toBeTruthy()
        expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    })

    it('mostra o suporte pelo WhatsApp já com os dados da barbearia', () => {
        renderSidebar({ id: 'u1', email: 'ze@barbearia.com', app_metadata: {} })

        const link = screen.getByRole('link', { name: 'Falar com o suporte do NAVAL pelo WhatsApp' })
        const url = new URL(link.getAttribute('href'))
        expect(url.origin + url.pathname).toBe('https://wa.me/5584996590488')
        expect(url.searchParams.get('text')).toContain('Barbearia: Barbearia do Zé')
        expect(url.searchParams.get('text')).toContain('/book/ze')
        expect(url.searchParams.get('text')).toContain('E-mail da conta: ze@barbearia.com')
        expect(link.getAttribute('target')).toBe('_blank')
        expect(link.getAttribute('rel')).toBe('noopener noreferrer')
        expect(link.textContent).toBe('Suporte')
    })

    it('mostra quantos agendamentos novos chegaram no item Agenda', () => {
        renderSidebar({ id: 'u1', app_metadata: {} }, { agendaBadge: 2 })
        const agenda = screen.getByRole('link', { name: /Agenda/ })
        expect(agenda.textContent).toContain('2')
        expect(agenda.getAttribute('aria-label')).toBe('Agenda, 2 agendamentos novos')
    })

    it('sem agendamento novo não mostra contador', () => {
        renderSidebar({ id: 'u1', app_metadata: {} })
        expect(screen.getByRole('link', { name: 'Agenda' }).getAttribute('aria-label')).toBeNull()
    })
})
