// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../services/api.js', () => ({
    default: { post: vi.fn() }
}))

const { default: api } = await import('../../services/api.js')
const { default: Setup } = await import('./index.jsx')

afterEach(() => {
    vi.clearAllMocks()
})

describe('Setup', () => {
    it('mostra a mensagem do servidor quando o endereço do perfil já existe (409)', async () => {
        api.post.mockRejectedValue({
            response: { status: 409, data: { error: 'Este endereço de perfil já está em uso.', code: 'PROFILE_SLUG_CONFLICT' } }
        })
        render(<MemoryRouter><Setup /></MemoryRouter>)

        fireEvent.change(screen.getByLabelText('Nome do barbeiro'), { target: { value: 'Zé' } })
        fireEvent.change(screen.getByLabelText('Nome da barbearia'), { target: { value: 'Barbearia do Zé' } })
        fireEvent.change(screen.getByLabelText('Telefone'), { target: { value: '84999991234' } })
        fireEvent.click(screen.getByRole('radio', { name: /Não/ }))
        fireEvent.click(screen.getByRole('button', { name: 'Criar minha barbearia' }))

        expect((await screen.findByRole('alert')).textContent).toBe('Este endereço de perfil já está em uso.')
    })
})
