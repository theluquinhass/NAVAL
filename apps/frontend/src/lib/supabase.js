import { AuthClient } from '@supabase/auth-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

/**
 * Only Supabase Auth: all data goes through our API, so the browser does not
 * need the database, storage, realtime and functions clients of supabase-js.
 * Same options as createClient(), including the storage key: changing it would
 * sign every owner out.
 */
export function createAuth(url, key) {
    const { hostname } = new URL(url)
    return new AuthClient({
        url: new URL('auth/v1', url.endsWith('/') ? url : `${url}/`).href,
        headers: { Authorization: `Bearer ${key}`, apikey: key },
        storageKey: `sb-${hostname.split('.')[0]}-auth-token`,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
        flowType: 'implicit'
    })
}

export const supabase = { auth: createAuth(supabaseUrl, supabaseKey) }
