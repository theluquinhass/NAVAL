import { Link } from 'react-router-dom'
import { NAV_LINKS } from '../content.js'
import { PROVIDER, isProviderComplete } from '../../../legal/entity.js'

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
                <nav className="landing-footer__column" aria-labelledby="footer-legal">
                    <h2 id="footer-legal">Legal</h2>
                    <ul>
                        <li><Link to="/termos">Termos de Uso</Link></li>
                        <li><Link to="/privacidade">Política de Privacidade</Link></li>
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
            {/* Supplier identification (Decreto 7.962/2013, art. 2º), shown once filled in legal/entity.js. */}
            {isProviderComplete(PROVIDER) && (
                <p className="landing-footer__provider">
                    NAVAL é fornecido por {PROVIDER.name}, CPF/CNPJ {PROVIDER.document}, {PROVIDER.address}.
                    Contato: <a href={`mailto:${PROVIDER.email}`}>{PROVIDER.email}</a>
                </p>
            )}
            <div className="landing-footer__bottom">
                <span>© {CURRENT_YEAR} NAVAL. Todos os direitos reservados.</span>
                <span>Feito para barbearias brasileiras.</span>
            </div>
        </footer>
    )
}
