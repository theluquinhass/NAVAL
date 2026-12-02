import { Link } from 'react-router-dom'
import { NAV_LINKS } from '../content.js'

const CURRENT_YEAR = new Date().getFullYear()

export default function SiteFooter() {
    return (
        <footer className="landing-footer">
            <div className="landing-footer__inner">
                <div className="landing-footer__brand">
                    <span className="landing-brand">
                        <span className="landing-brand__mark" aria-hidden="true">N</span>
                        NAVAL
                    </span>
                    <p>Agenda, clientes e financeiro para barbearias, em um painel simples de usar.</p>
                </div>
                <nav className="landing-footer__column" aria-labelledby="footer-product">
                    <h2 id="footer-product">Produto</h2>
                    <ul>
                        {NAV_LINKS.map((link) => (
                            <li key={link.href}><a href={link.href}>{link.label}</a></li>
                        ))}
                    </ul>
                </nav>
                <nav className="landing-footer__column" aria-labelledby="footer-access">
                    <h2 id="footer-access">Acesso</h2>
                    <ul>
                        <li><Link to="/login">Entrar</Link></li>
                        <li><Link to="/register">Criar conta</Link></li>
                    </ul>
                </nav>
            </div>
            <div className="landing-footer__bottom">
                <span>© {CURRENT_YEAR} NAVAL. Todos os direitos reservados.</span>
                <span>Feito para barbearias brasileiras.</span>
            </div>
        </footer>
    )
}
