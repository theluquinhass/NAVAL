// Frozen copies of every published version of the legal documents
// (Decreto 7.962/2013, art. 4º, IV: the owner must be able to keep and
// reproduce the contract they accepted). Files are created by
// `npm run legal:snapshot` as versoes/<page id>-<YYYY-MM-DD>.md, already
// filled with the supplier data of that day, and never edited afterwards
// (archive.test.js checks them against versoes/manifest.json).

export const VERSION_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const FILE_PATTERN = /\/([a-z-]+)-(\d{4}-\d{2}-\d{2})\.md$/

const files = import.meta.glob('./versoes/*.md', { query: '?raw', import: 'default', eager: true })

function indexArchive(entries) {
    const archive = {}
    for (const [path, source] of Object.entries(entries)) {
        const match = FILE_PATTERN.exec(path)
        if (!match) continue
        const [, pageId, version] = match
        archive[pageId] = { ...(archive[pageId] ?? {}), [version]: source }
    }
    return archive
}

const ARCHIVE = indexArchive(files)

/** Archived versions of a page, newest first. */
export function archivedVersions(pageId, archive = ARCHIVE) {
    return Object.keys(archive[pageId] ?? {}).sort().reverse()
}

/** The frozen text of one version, or null. */
export function archivedSource(pageId, version, archive = ARCHIVE) {
    if (!VERSION_PATTERN.test(version ?? '')) return null
    return archive[pageId]?.[version] ?? null
}

export { indexArchive }
