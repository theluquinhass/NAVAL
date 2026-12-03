// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

let emitAuthEvent
vi.mock('../lib/supabase', () => ({
    supabase: {
        auth: {
            getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
            onAuthStateChange: vi.fn((callback) => {
                emitAuthEvent = callback
                return { data: { subscription: { unsubscribe: vi.fn() } } }
            }),
            signOut: vi.fn()
        }
    }
}))

const { AuthProvider } = await import('./AuthContext.jsx')

afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
})

describe('AuthProvider', () => {
    it('leva o link de recuperação para a tela de nova senha quando ele chega em outra página', async () => {
        const replace = vi.fn()
        vi.stubGlobal('location', { ...window.location, pathname: '/', replace })
        await act(async () => { render(<AuthProvider><p>app</p></AuthProvider>) })

        act(() => emitAuthEvent('PASSWORD_RECOVERY', { user: { id: 'u1' } }))

        expect(replace).toHaveBeenCalledWith('/redefinir-senha')
    })

    it('não redireciona quando já está na tela de nova senha', async () => {
        const replace = vi.fn()
        vi.stubGlobal('location', { ...window.location, pathname: '/redefinir-senha', replace })
        await act(async () => { render(<AuthProvider><p>app</p></AuthProvider>) })

        act(() => emitAuthEvent('PASSWORD_RECOVERY', { user: { id: 'u1' } }))
        act(() => emitAuthEvent('SIGNED_IN', { user: { id: 'u1' } }))

        expect(replace).not.toHaveBeenCalled()
    })
})
