// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

const { default: NotFound } = await import('./index.jsx')

describe('Página não encontrada', () => {
    it('explica o erro e leva de volta ao início ou ao login', () => {
        render(<MemoryRouter initialEntries={['/book/slug-errado/x']}><NotFound /></MemoryRouter>)

        expect(screen.getByRole('heading', { level: 1, name: 'Página não encontrada' })).toBeTruthy()
        expect(screen.getByRole('link', { name: 'Ir para o início' }).getAttribute('href')).toBe('/')
        expect(screen.getByRole('link', { name: 'Entrar no painel' }).getAttribute('href')).toBe('/login')
        expect(document.title).toBe('Página não encontrada · NAVAL')
    })
})
