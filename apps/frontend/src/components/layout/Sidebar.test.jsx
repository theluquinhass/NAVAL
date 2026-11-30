// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AuthContext } from '../../contexts/authContext.js'
import { ProfileContext } from '../../contexts/profileContext.js'
import Sidebar from './Sidebar.jsx'

function renderSidebar(user) {
    render(
        <AuthContext.Provider value={{ user }}>
            <ProfileContext.Provider value={{ profile: { name: 'Barbearia do Zé', slug: 'ze' } }}>
                <MemoryRouter initialEntries={['/dashboard']}>
                    <Sidebar isMobile={false} isOpen={false} onClose={() => {}} />
                </MemoryRouter>
            </ProfileContext.Provider>
        </AuthContext.Provider>
    )
}

describe('Sidebar', () => {
    it('mostra o link do painel admin só para administradores', () => {
        renderSidebar({ id: 'u1', app_metadata: { role: 'admin' } })
        expect(screen.getByRole('link', { name: 'Admin' }).getAttribute('href')).toBe('/admin/barbershops')
    })

    it('esconde o link do painel admin para donos de barbearia', () => {
        renderSidebar({ id: 'u2', app_metadata: {}, user_metadata: { role: 'admin' } })
        expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull()
    })
})
