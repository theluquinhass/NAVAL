// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ErrorBoundary from './ErrorBoundary.jsx'

function Boom({ error }) {
    throw error
}

function memoryStorage() {
    const values = {}
    return { getItem: (key) => values[key] ?? null, setItem: (key, value) => { values[key] = value } }
}

beforeEach(() => {
    // React and the boundary log caught errors; keep the test output clean.
    vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('ErrorBoundary', () => {
    it('mostra uma tela em pt-BR com botão para recarregar', () => {
        const onReload = vi.fn()
        render(<ErrorBoundary onReload={onReload}><Boom error={new Error('boom')} /></ErrorBoundary>)

        expect(screen.getByRole('heading', { name: 'Algo deu errado' })).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Recarregar' }))
        expect(onReload).toHaveBeenCalledTimes(1)
    })

    it('recarrega sozinho uma vez quando um chunk antigo falha depois de um deploy', () => {
        const reload = vi.fn()
        const reloadOptions = { storage: memoryStorage(), now: 5_000_000, reload }
        const chunkError = new TypeError('Failed to fetch dynamically imported module: /assets/Finance-old.js')

        render(<ErrorBoundary reloadOptions={reloadOptions}><Boom error={chunkError} /></ErrorBoundary>)
        expect(reload).toHaveBeenCalledTimes(1)
    })

    it('não recarrega sozinho para erros comuns', () => {
        const reload = vi.fn()
        render(<ErrorBoundary reloadOptions={{ storage: memoryStorage(), reload }}><Boom error={new Error('boom')} /></ErrorBoundary>)
        expect(reload).not.toHaveBeenCalled()
        expect(screen.getByRole('button', { name: 'Recarregar' })).toBeTruthy()
    })
})
