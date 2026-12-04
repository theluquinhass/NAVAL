// Authenticated routers are mounted without a path prefix, so without this
// guard any unknown URL would hit authMiddleware and answer 401 instead of 404.
// It lets through only paths whose first segment belongs to a real route.

function firstSegment(path) {
    return String(path).split('/')[1] ?? ''
}

/** First path segments (e.g. 'services', 'finance') declared by the routers. */
export function routeSegments(routers) {
    const segments = new Set()
    for (const router of routers) {
        for (const layer of router.stack) {
            const path = layer.route?.path
            if (typeof path === 'string') segments.add(firstSegment(path))
        }
    }
    return segments
}

/**
 * @param {import('express').Router[]} routers routers mounted without a prefix
 * @param {string[]} [extraSegments] segments mounted with a prefix (e.g. 'admin')
 */
export function rejectUnknownRoutes(routers, extraSegments = []) {
    const known = new Set([...routeSegments(routers), ...extraSegments])
    return (req, res, next) => {
        if (known.has(firstSegment(req.path))) return next()
        return res.status(404).json({ error: 'Rota não encontrada.', code: 'NOT_FOUND' })
    }
}
