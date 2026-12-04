/**
 * The owner accepts the exact versions shown on screen. A stale page (version
 * changed meanwhile) is refused so the owner reads the new text first.
 * @param {unknown} body { acceptances: { terms: '2026-12-15', privacy: '...' } }
 * @param {Record<string, string>} required current published versions
 */
export function validateAcceptances(body, required) {
    const acceptances = body?.acceptances
    if (!acceptances || typeof acceptances !== 'object' || Array.isArray(acceptances)) {
        return { error: 'Informe os documentos aceitos.' }
    }
    const documents = Object.keys(acceptances)
    if (documents.length === 0) return { error: 'Informe os documentos aceitos.' }
    for (const document of documents) {
        if (!required[document]) return { error: 'Documento desconhecido ou ainda não publicado.' }
        if (acceptances[document] !== required[document]) {
            return { error: 'Este documento foi atualizado. Recarregue a página e leia a versão nova.', code: 'LEGAL_VERSION_OUTDATED' }
        }
    }
    return { documents }
}
