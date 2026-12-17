// Photos of the booking page kept in memory for a few minutes: a popular link
// must not read the same 300 KB from the database on every visit.
// A new photo has a new version (?v=), so it never waits for this cache.
// Replacing or removing a photo calls clear(). Single API instance, like the rate limits.
const DEFAULT_TTL_MS = 5 * 60_000
const DEFAULT_MAX_ENTRIES = 100

export function createImageCache({ ttlMs = DEFAULT_TTL_MS, maxEntries = DEFAULT_MAX_ENTRIES, now = Date.now } = {}) {
    const entries = new Map()
    return {
        get(key) {
            const entry = entries.get(key)
            if (!entry) return null
            if (entry.expiresAt > now()) return entry.jpeg
            entries.delete(key)
            return null
        },
        set(key, jpeg) {
            entries.delete(key)
            entries.set(key, { jpeg, expiresAt: now() + ttlMs })
            // Map keeps insertion order: drop the oldest.
            if (entries.size > maxEntries) entries.delete(entries.keys().next().value)
        },
        clear: () => entries.clear()
    }
}

export const bookingImageCache = createImageCache()
