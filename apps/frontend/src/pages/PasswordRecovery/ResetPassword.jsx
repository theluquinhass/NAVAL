import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import PasswordField from '../../components/PasswordField.jsx'
import { useAuth } from '../../hooks/useAuth.js'
import { supabase } from '../../lib/supabase.js'
import { getAuthErrorMessage } from '../../utils/authErrors.js'
import { FORGOT_PASSWORD_PATH } from '../../routes/authPaths.js'
import AuthCardBrand from './AuthCardBrand.jsx'
import '../../styles/auth.css'
import { usePageTitle } from '../../hooks/usePageTitle.js'

const MIN_PASSWORD_LENGTH = 8
const MISMATCH_MESSAGE = 'As senhas não conferem. Digite a mesma senha nos dois campos.'

// Step 2 of the password recovery. The e-mail link signs the user in with a
// recovery session (Supabase reads it from the URL); here they choose the new
// password. Without that session the link was invalid, expired or reused.
export default function ResetPassword() {
    usePageTitle('Nova senha')
    const { user } = useAuth()
    const navigate = useNavigate()
    const [password, setPassword] = useState('')
    const [confirmation, setConfirmation] = useState('')
    const [error, setError] = useState('')
    const [mismatch, setMismatch] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const confirmationRef = useRef(null)

    async function handleSubmit(event) {
        event.preventDefault()
        if (password !== confirmation) {
            setMismatch(true)
            setError(MISMATCH_MESSAGE)
            confirmationRef.current?.focus()
            return
        }
        setError('')
        setSubmitting(true)
        try {
            const { error: updateError } = await supabase.auth.updateUser({ password })
            if (updateError) throw updateError
            navigate('/dashboard', { replace: true })
        } catch (requestError) {
            setError(getAuthErrorMessage(requestError, 'Não foi possível salvar a nova senha. Tente novamente.'))
        } finally {
            setSubmitting(false)
        }
    }

    if (!user) {
        return (
            <main className="auth-page">
                <section className="auth-card">
                    <AuthCardBrand />
                    <h1>Link inválido ou expirado</h1>
                    <p className="auth-card__subtitle">O link de recuperação vale por pouco tempo e só pode ser usado uma vez. Peça um novo para continuar.</p>
                    <div className="auth-links">
                        <Link to={FORGOT_PASSWORD_PATH}>Pedir um novo link</Link>
                        <Link to="/login">Voltar para o login</Link>
                    </div>
                </section>
            </main>
        )
    }

    return (
        <main className="auth-page">
            <section className="auth-card">
                <AuthCardBrand />
                <h1>Criar nova senha</h1>
                <p className="auth-card__subtitle">Conta: {user.email}</p>

                <form className="auth-form" onSubmit={handleSubmit}>
                    {error && <p id="reset-password-error" className="auth-feedback auth-feedback--error" role="alert">{error}</p>}
                    <PasswordField
                        id="reset-password"
                        label="Nova senha"
                        value={password}
                        onChange={(event) => { setPassword(event.target.value); setError(''); setMismatch(false) }}
                        autoComplete="new-password"
                        minLength={MIN_PASSWORD_LENGTH}
                        placeholder="Mínimo de 8 caracteres"
                        required
                    />
                    <PasswordField
                        id="reset-password-confirmation"
                        label="Confirmar nova senha"
                        value={confirmation}
                        onChange={(event) => { setConfirmation(event.target.value); setError(''); setMismatch(false) }}
                        autoComplete="new-password"
                        minLength={MIN_PASSWORD_LENGTH}
                        placeholder="Repita a nova senha"
                        invalid={mismatch}
                        describedBy={mismatch ? 'reset-password-error' : undefined}
                        inputRef={confirmationRef}
                        required
                    />
                    <button className="auth-submit" type="submit" disabled={submitting}>
                        {submitting ? 'Salvando...' : 'Salvar nova senha'}
                    </button>
                </form>
            </section>
        </main>
    )
}
