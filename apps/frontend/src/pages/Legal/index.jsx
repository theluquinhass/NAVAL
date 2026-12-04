import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import LegalMarkdown from '../../legal/LegalMarkdown.jsx'
import { fillTokens } from '../../legal/entity.js'
import { LEGAL_PAGES } from '../../legal/documents.js'
import { archivedSource, archivedVersions } from '../../legal/archive.js'
import { getLegalVersions } from '../../services/legalApi.js'
import './legal.css'

function formatVersion(version) {
    const [year, month, day] = version.split('-')
    return `${day}/${month}/${year}`
}

function ArchivedNotice({ page, version }) {
    return (
        <p className="legal-page__draft legal-page__archived" role="note">
            <strong>Versão de {formatVersion(version)}, arquivada.</strong> É o texto que valia para quem aceitou a partir dessa data.{' '}
            <Link to={page.path}>Ver a versão atual</Link>
        </p>
    )
}

function VersionHistory({ page, versions, current }) {
    if (versions.length === 0) return null
    return (
        <section className="legal-page__history" aria-labelledby="legal-history-title">
            <h2 id="legal-history-title">Versões publicadas</h2>
            <ul>
                {versions.map((version) => (
                    <li key={version}>
                        {version === current
                            ? <span>{formatVersion(version)} (você está vendo esta)</span>
                            : <Link to={`${page.path}/versoes/${version}`}>{formatVersion(version)}</Link>}
                    </li>
                ))}
            </ul>
        </section>
    )
}

// Public page for one legal document: the current text (a draft until the
// document has a published version in apps/backend/src/config/legal.js) or,
// at <path>/versoes/<YYYY-MM-DD>, the frozen copy of a past version.
export default function LegalPage({ documentId }) {
    const { version: requestedVersion } = useParams()
    const page = LEGAL_PAGES.find((item) => item.id === documentId)
    const [currentVersion, setCurrentVersion] = useState(undefined)
    const versions = archivedVersions(page.id)
    const archived = requestedVersion ? archivedSource(page.id, requestedVersion) : null
    const source = useMemo(() => (requestedVersion ? archived : fillTokens(page.source)), [requestedVersion, archived, page.source])

    useEffect(() => {
        const previous = document.title
        document.title = requestedVersion ? `${page.title} (${requestedVersion}) · NAVAL` : `${page.title} · NAVAL`
        return () => { document.title = previous }
    }, [page.title, requestedVersion])

    useEffect(() => {
        if (requestedVersion) return undefined
        let active = true
        getLegalVersions()
            .then((published) => { if (active) setCurrentVersion(published[page.acceptance] ?? null) })
            .catch(() => { if (active) setCurrentVersion(null) })
        return () => { active = false }
    }, [page.acceptance, requestedVersion])

    return (
        <main className="legal-page">
            <nav className="legal-page__nav" aria-label="Documentos legais">
                <Link to="/" className="legal-page__brand"><span aria-hidden="true">N</span>NAVAL</Link>
                <ul>
                    {LEGAL_PAGES.map((item) => (
                        <li key={item.id}>
                            <Link to={item.path} aria-current={item.id === documentId && !requestedVersion ? 'page' : undefined}>{item.title}</Link>
                        </li>
                    ))}
                </ul>
            </nav>
            <article className="legal-page__document">
                {requestedVersion && !archived && (
                    <>
                        <h1>Versão não encontrada</h1>
                        <p>Não existe versão publicada deste documento com essa data. <Link to={page.path}>Ver a versão atual</Link></p>
                    </>
                )}
                {archived && <ArchivedNotice page={page} version={requestedVersion} />}
                {!requestedVersion && currentVersion === null && (
                    <p className="legal-page__draft" role="note">
                        <strong>Minuta em revisão.</strong> Este documento ainda não está em vigor e pode mudar antes da publicação.
                    </p>
                )}
                {!requestedVersion && currentVersion && <p className="legal-page__version">Versão em vigor: {currentVersion}</p>}
                {source && <LegalMarkdown source={source} />}
                <VersionHistory page={page} versions={versions} current={requestedVersion ?? currentVersion} />
            </article>
        </main>
    )
}
