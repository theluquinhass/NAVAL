import { createUserClient } from '../config/supabase.js'
import { LEGAL_DOCUMENTS, LEGAL_DOCUMENT_VERSIONS } from '../config/legal.js'

const MAX_USER_AGENT_LENGTH = 300

/** Published documents only: { terms: '2026-12-15' } while privacy is still a draft. */
export function requiredVersions(versions = LEGAL_DOCUMENT_VERSIONS) {
    return Object.fromEntries(Object.entries(versions).filter(([, version]) => version))
}

/**
 * Which current versions the user has already accepted.
 * @returns {Promise<{ required: Record<string,string>, pending: string[] }>}
 */
export async function getAcceptanceStatus(token, userId, versions = LEGAL_DOCUMENT_VERSIONS) {
    const required = requiredVersions(versions)
    const documents = Object.keys(required)
    if (documents.length === 0) return { required, pending: [] }

    const { data, error } = await createUserClient(token)
        .from('legal_acceptances')
        .select('document, version')
        .eq('user_id', userId)
        .in('document', documents)
    if (error) throw new Error('LEGAL_READ_FAILED', { cause: error })

    const accepted = new Set((data ?? []).map((row) => `${row.document}@${row.version}`))
    return { required, pending: documents.filter((document) => !accepted.has(`${document}@${required[document]}`)) }
}

/**
 * Records the acceptance of the current versions (server clock; IP and
 * browser kept as evidence). Accepting the same version twice is a no-op.
 */
export async function recordAcceptances(token, userId, documents, { ip, userAgent }, versions = LEGAL_DOCUMENT_VERSIONS) {
    const rows = documents.map((document) => ({
        user_id: userId,
        document,
        version: versions[document],
        ip: ip ?? null,
        user_agent: userAgent ? userAgent.slice(0, MAX_USER_AGENT_LENGTH) : null
    }))
    const supabase = createUserClient(token)
    for (const row of rows) {
        const { error } = await supabase.from('legal_acceptances').insert(row)
        if (error && error.code !== '23505') throw new Error('LEGAL_RECORD_FAILED', { cause: error })
    }
    return getAcceptanceStatus(token, userId, versions)
}

export { LEGAL_DOCUMENTS }
