import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase.js'
import { getAuthErrorMessage } from '../../utils/authErrors.js'
import { resetPasswordRedirectUrl } from '../../routes/authPaths.js'
import AuthCardBrand from './AuthCardBrand.jsx'
import '../../styles/auth.css'
import { usePageTitle } from '../../hooks/usePageTitle.js'

// Step 1 of the password recovery: e-mails a link that opens /redefinir-senha.
// The answer never says whether the e-mail has an account.
export default function ForgotPassword() {
    usePageTitle('Recuperar senha')
    const [email, setEmail] = useState('')
    const [sentTo, setSentTo] = useState('')
    const [error, setError] = useState('')
    const [submitting, setSubmitting] = useState(false)

    async function handleSubmit(event) {
        event.preventDefault()
        const address = email.trim().toLowerCase()
        setError('')
        setSubmitting(true)
        try {
            const { error: resetError } = await supabase.auth.resetPasswordForEmail(address, {
                redirectTo: resetPasswordRedirectUrl()
            })
            if (resetError) throw resetError
            setSentTo(address)
        } catch (requestError) {
            setError(getAuthErrorMessage(requestError, 'Não foi possível enviar o link. Tente novamente.'))
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <main className="auth-page">
            <section className="auth-card">
                <AuthCardBrand />
                <h1>Recuperar senha</h1>
                <p className="auth-card__subtitle">Informe o e-mail da sua conta e enviaremos um link para você criar uma nova senha.</p>

                {sentTo ? (
                    <p className="auth-feedback auth-form" role="status">
                        Se existir uma conta com {sentTo}, você vai receber um link para criar uma nova senha. Confira também a caixa de spam.
                    </p>
                ) : (
                    <form className="auth-form" onSubmit={handleSubmit}>
                        {error && <p className="auth-feedback auth-feedback--error" role="alert">{error}</p>}
                        <div className="auth-field">
                            <label htmlFor="recovery-email">E-mail da conta</label>
                            <input
                                id="recovery-email"
                                type="email"
                                value={email}
                                onChange={(event) => { setEmail(event.target.value); setError('') }}
                                autoComplete="email"
                                placeholder="voce@email.com"
                                required
                            />
                        </div>
                        <button className="auth-submit" type="submit" disabled={submitting}>
                            {submitting ? 'Enviando...' : 'Enviar link'}
                        </button>
                    </form>
                )}

                <div className="auth-links">
                    <span>Lembrou a senha?</span>
                    <Link to="/login">Voltar para o login</Link>
                </div>
            </section>
        </main>
    )
}
