import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import LegalMarkdown from '../../legal/LegalMarkdown.jsx'
import { fillTokens } from '../../legal/entity.js'
import { LEGAL_PAGES } from '../../legal/documents.js'
import { getLegalVersions } from '../../services/legalApi.js'
import './legal.css'

// Public page for one legal document. While the document has no published
// version (apps/backend/src/config/legal.js) it is shown as a draft.
export default function LegalPage({ documentId }) {
    const page = LEGAL_PAGES.find((item) => item.id === documentId)
    const [version, setVersion] = useState(undefined)
    const source = useMemo(() => fillTokens(page.source), [page.source])

    useEffect(() => {
        const previous = document.title
        document.title = `${page.title} · NAVAL`
        return () => { document.title = previous }
    }, [page.title])

    useEffect(() => {
        let active = true
        getLegalVersions()
            .then((versions) => { if (active) setVersion(versions[page.acceptance] ?? null) })
            .catch(() => { if (active) setVersion(null) })
        return () => { active = false }
    }, [page.acceptance])

    return (
        <main className="legal-page">
            <nav className="legal-page__nav" aria-label="Documentos legais">
                <Link to="/" className="legal-page__brand"><span aria-hidden="true">N</span>NAVAL</Link>
                <ul>
                    {LEGAL_PAGES.map((item) => (
                        <li key={item.id}>
                            <Link to={item.path} aria-current={item.id === documentId ? 'page' : undefined}>{item.title}</Link>
                        </li>
                    ))}
                </ul>
            </nav>
            <article className="legal-page__document">
                {version === null && (
                    <p className="legal-page__draft" role="note">
                        <strong>Minuta em revisão.</strong> Este documento ainda não está em vigor e pode mudar antes da publicação.
                    </p>
                )}
                {version && <p className="legal-page__version">Versão em vigor: {version}</p>}
                <LegalMarkdown source={source} />
            </article>
        </main>
    )
}
