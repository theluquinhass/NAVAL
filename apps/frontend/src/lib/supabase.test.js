// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Stored by supabase-js before the app used auth-js directly: the same key
// must be read, or every owner would be signed out by a deploy.
const STORAGE_KEY = 'sb-projeto-auth-token'

let createAuth
beforeEach(async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://projeto.supabase.co')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'chave-publica')
    vi.resetModules()
    ;({ createAuth } = await import('./supabase.js'))
})
afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    window.localStorage.clear()
})

describe('cliente de login', () => {
    it('reconhece a sessão que já estava salva no navegador', async () => {
        const expiresAt = Math.floor(Date.now() / 1000) + 3600
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
            access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: expiresAt, user: { id: 'user-1' }
        }))
        const auth = createAuth('https://projeto.supabase.co', 'chave-publica')
        const { data } = await auth.getSession()
        expect(data.session?.user.id).toBe('user-1')
        await auth.stopAutoRefresh()
    })

    it('entra pelo endereço do Supabase Auth com a chave pública', async () => {
        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error_code: 'invalid_credentials', msg: 'x' }), { status: 400 }))
        vi.stubGlobal('fetch', fetchMock)
        const auth = createAuth('https://projeto.supabase.co', 'chave-publica')
        const { error } = await auth.signInWithPassword({ email: 'a@b.com', password: 'errada' })
        expect(error).toBeTruthy()
        const [url, options] = fetchMock.mock.calls[0]
        expect(url).toBe('https://projeto.supabase.co/auth/v1/token?grant_type=password')
        const headers = new Headers(options.headers)
        expect(headers.get('apikey')).toBe('chave-publica')
        expect(headers.get('authorization')).toBe('Bearer chave-publica')
        await auth.stopAutoRefresh()
    })
})
