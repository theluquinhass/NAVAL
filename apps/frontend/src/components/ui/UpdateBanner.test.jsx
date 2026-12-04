// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../hooks/useNewVersion.js', () => ({ useNewVersion: vi.fn() }))
const { useNewVersion } = await import('../../hooks/useNewVersion.js')
const { default: UpdateBanner } = await import('./UpdateBanner.jsx')

afterEach(() => vi.clearAllMocks())

describe('faixa de nova versão', () => {
    it('não aparece enquanto a versão é a mesma', () => {
        useNewVersion.mockReturnValue(false)
        const { container } = render(<UpdateBanner reload={vi.fn()} />)
        expect(container.textContent).toBe('')
    })

    it('mostra o aviso e só recarrega quando a pessoa pede', () => {
        useNewVersion.mockReturnValue(true)
        const reload = vi.fn()
        render(<UpdateBanner reload={reload} />)

        expect(screen.getByRole('status').textContent).toContain('Nova versão do NAVAL disponível.')
        expect(reload).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
        expect(reload).toHaveBeenCalledTimes(1)
    })
})
