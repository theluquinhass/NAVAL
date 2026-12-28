import { useEffect, useState } from 'react'
import { useAuth } from '../../hooks/useAuth.js'
import { supabase } from '../../lib/supabase.js'
import { acceptLegalDocuments, getLegalAcceptances } from '../../services/legalApi.js'
import { getErrorMessage } from '../../utils/dashboard.js'
import DataRights from '../account/DataRights.jsx'
import { LEGAL_DOCUMENT_LINKS, clearedUsers } from './legalGateState.js'
import '../../styles/auth.css'

// Before using the panel, the owner accepts the current version of each
// published legal document (CDC, art. 46; the API records version, date and IP).
// While nothing is published the API answers no pending documents and this
// renders the page directly. A failed check does not lock the owner out: it is
// asked again on the next visit.
export default function LegalGate({ userId, children }) {
    const { signOut } = useAuth()
    const [status, setStatus] = useState(() => (clearedUsers.has(userId) ? { pending: [] } : null))
    const [checked, setChecked] = useState(false)
    const [saving, setSaving] = useState(false)
    const [signingOut, setSigningOut] = useState(false)
    const [error, setError] = useState('')

    useEffect(() => {
        if (clearedUsers.has(userId)) return undefined
        let active = true
        getLegalAcceptances()
            .then((result) => {
                if (!active) return
                const pending = Array.isArray(result?.pending) ? result.pending : []
                if (pending.length === 0) clearedUsers.add(userId)
                setStatus({ required: result?.required ?? {}, pending })
            })
            .catch(() => { if (active) setStatus({ pending: [] }) })
        return () => { active = false }
    }, [userId])

    if (!status) return <p className="dashboard-loading" role="status">Carregando...</p>
    if (status.pending.length === 0) return children

    async function handleSubmit(event) {
        event.preventDefault()
        if (!checked) {
            setError('Marque a caixa para continuar.')
            return
        }
        setSaving(true)
        setError('')
        try {
            const acceptances = Object.fromEntries(status.pending.map((document) => [document, status.required[document]]))
            const result = await acceptLegalDocuments(acceptances)
            if (result.pending.length === 0) clearedUsers.add(userId)
            setStatus(result)
        } catch (requestError) {
            setError(getErrorMessage(requestError, 'Não foi possível registrar o aceite.', {
                409: 'Um documento foi atualizado agora há pouco. Recarregue a página e leia a versão nova.'
            }))
        } finally {
            setSaving(false)
        }
    }

    // Same as the sidebar: leaving must work even if Supabase is unreachable.
    // Without a session, ProtectedRoute goes to /login.
    async function handleSignOut() {
        setSigningOut(true)
        const { error: signOutError } = await signOut()
        if (signOutError) await supabase.auth.signOut({ scope: 'local' })
        setSigningOut(false)
    }

    const documents = status.pending.map((document) => LEGAL_DOCUMENT_LINKS[document]).filter(Boolean)

    return (
        <main className="auth-page">
            <section className="auth-card" aria-labelledby="legal-gate-title">
                <div className="auth-card__brand">
                    <span className="auth-card__mark" aria-hidden="true">N</span>
                    <span className="auth-card__eyebrow">NAVAL</span>
                </div>
                <h1 id="legal-gate-title">Antes de continuar</h1>
                <p className="auth-card__subtitle">
                    Leia {documents.length > 1 ? 'os documentos abaixo' : 'o documento abaixo'}. Eles explicam o que o NAVAL faz,
                    quanto custa, como cancelar e como cuidamos dos dados da sua barbearia e dos seus clientes.
                </p>
                <ul className="legal-gate__links">
                    {documents.map((document) => (
                        <li key={document.path}>
                            <a href={document.path} target="_blank" rel="noopener noreferrer">{document.label}</a>
                        </li>
                    ))}
                </ul>
                <form className="auth-form" onSubmit={handleSubmit} noValidate>
                    {error && <p className="auth-feedback auth-feedback--error" role="alert">{error}</p>}
                    <label className="legal-gate__check">
                        <input type="checkbox" checked={checked} onChange={(event) => { setChecked(event.target.checked); setError('') }} />
                        <span>Li e aceito {documents.map((document) => document.label).join(' e a ')}.</span>
                    </label>
                    <button className="auth-submit" type="submit" disabled={saving}>
                        {saving ? 'Registrando...' : 'Continuar'}
                    </button>
                </form>
                {/* These rights do not depend on accepting anything (LGPD, art. 18). */}
                <details className="legal-gate__data">
                    <summary>Baixar seus dados ou excluir a conta</summary>
                    <DataRights />
                </details>
                <button className="ui-button ui-button--ghost legal-gate__signout" type="button" disabled={saving || signingOut} onClick={handleSignOut}>
                    {signingOut ? 'Saindo...' : 'Sair da conta'}
                </button>
            </section>
        </main>
    )
}
