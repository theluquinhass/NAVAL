// Fake authenticated session for E2E of dashboard pages. supabase-js reads it
// from localStorage (key derived from the placeholder VITE_SUPABASE_URL), so no
// real Supabase project is contacted. All API calls are mocked per test.
const STORAGE_KEY = 'sb-example-auth-token'

function base64Url(value) {
    return Buffer.from(JSON.stringify(value)).toString('base64url')
}

// Default: an active subscription, so dashboard specs are not redirected to /assinatura.
export const ACTIVE_BILLING = { status: 'active', hasAccess: true }

export async function signInWithFakeSession(page, profile, billing = ACTIVE_BILLING, appMetadata = {}) {
    const exp = Math.floor(Date.now() / 1000) + 3600
    const user = {
        id: '11111111-1111-4111-8111-111111111111',
        aud: 'authenticated',
        role: 'authenticated',
        email: 'dono@example.com',
        app_metadata: appMetadata,
        user_metadata: {},
        created_at: new Date().toISOString()
    }
    const token = `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url({ sub: user.id, exp, role: 'authenticated' })}.sig`
    const session = { access_token: token, refresh_token: 'refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer', user }

    await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify(session)])
    // Registered first so it has the lowest priority: any API call a test did
    // not mock fails loudly instead of reaching a real backend.
    await page.route('**/api/**', (route) => route.fulfill({ status: 501, json: { error: `Sem mock: ${new URL(route.request().url()).pathname}`, code: 'E2E_UNMOCKED' } }))
    await page.route('https://example.supabase.co/**', (route) => route.fulfill({ json: {} }))
    await page.route('**/api/profile', (route) => route.fulfill({ json: { profile, billing } }))
}
