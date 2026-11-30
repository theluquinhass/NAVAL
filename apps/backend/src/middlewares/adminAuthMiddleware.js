import { supabase } from '../config/supabase.js'

// Runs after authMiddleware (which populates req.accessToken).
// Makes a fresh getUser call to read app_metadata, which the auth cache does
// not store. Admin routes are low-traffic so the extra round-trip is acceptable.
const ADMIN_RESOLVED = Symbol('adminResolved')

export default async function adminAuthMiddleware(req, res, next) {
    if (req[ADMIN_RESOLVED]) return next()
    req[ADMIN_RESOLVED] = true

    const jwt = req.accessToken
    if (!jwt) return res.status(401).json({ error: 'Acesso negado.' })

    try {
        const { data, error } = await supabase.auth.getUser(jwt)
        if (error || !data?.user) {
            return res.status(401).json({ error: 'Token inválido ou expirado.' })
        }

        if (data.user.app_metadata?.role !== 'admin') {
            return res.status(403).json({ error: 'Acesso restrito.', code: 'FORBIDDEN' })
        }

        next()
    } catch {
        return res.status(500).json({ error: 'Falha na comunicação com o Supabase.' })
    }
}
