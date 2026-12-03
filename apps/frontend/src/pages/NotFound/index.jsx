import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import '../../styles/auth.css'

// Fallback for any unknown URL (e.g. a mistyped booking link).
export default function NotFound() {
    useEffect(() => {
        const previous = document.title
        document.title = 'Página não encontrada · NAVAL'
        return () => { document.title = previous }
    }, [])

    return (
        <main className="auth-page">
            <section className="auth-card">
                <div className="auth-card__brand">
                    <span className="auth-card__mark" aria-hidden="true">N</span>
                    <span className="auth-card__eyebrow">NAVAL</span>
                </div>
                <p className="auth-card__step">Erro 404</p>
                <h1>Página não encontrada</h1>
                <p className="auth-card__subtitle">
                    O endereço pode estar errado ou a página não existe mais. Se você recebeu um link de agendamento, confira com a barbearia se ele está completo.
                </p>
                <div className="auth-links">
                    <Link to="/">Ir para o início</Link>
                    <Link to="/login">Entrar no painel</Link>
                </div>
            </section>
        </main>
    )
}
