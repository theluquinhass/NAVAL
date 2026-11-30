// Fixed-window rate limit per client IP, kept in memory. Enough for a single
// API instance; with several instances behind a load balancer each one keeps
// its own counters (the limit becomes per instance).
// req.ip honors app.set('trust proxy') so it is the real client behind nginx.

const DEFAULT_MAX_KEYS = 10_000

/**
 * @param {{ windowMs: number, max: number, maxKeys?: number, now?: () => number }} options
 */
export function createRateLimit({ windowMs, max, maxKeys = DEFAULT_MAX_KEYS, now = Date.now }) {
    const windows = new Map()

    function prune(currentTime) {
        for (const [key, entry] of windows) {
            if (entry.resetAt <= currentTime) windows.delete(key)
        }
        // Still too many live keys: drop the oldest (Map keeps insertion order).
        while (windows.size > maxKeys) windows.delete(windows.keys().next().value)
    }

    function rateLimit(req, res, next) {
        const currentTime = now()
        const key = req.ip ?? 'unknown'
        const previous = windows.get(key)
        const entry = previous && previous.resetAt > currentTime
            ? { count: previous.count + 1, resetAt: previous.resetAt }
            : { count: 1, resetAt: currentTime + windowMs }

        windows.delete(key)
        windows.set(key, entry)
        if (windows.size > maxKeys) prune(currentTime)

        if (entry.count > max) {
            res.set('Retry-After', String(Math.ceil((entry.resetAt - currentTime) / 1000)))
            return res.status(429).json({ error: 'Muitas tentativas. Aguarde um pouco e tente novamente.', code: 'RATE_LIMITED' })
        }
        return next()
    }

    rateLimit.size = () => windows.size
    return rateLimit
}
