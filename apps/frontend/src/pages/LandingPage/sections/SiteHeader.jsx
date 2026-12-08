import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../../components/ui/Icon.jsx'
import { NAV_LINKS } from '../content.js'

const MENU_ID = 'landing-menu'

export default function SiteHeader() {
    const [isMenuOpen, setIsMenuOpen] = useState(false)

    useEffect(() => {
        if (!isMenuOpen) return undefined
        const closeOnEscape = (event) => {
            if (event.key === 'Escape') setIsMenuOpen(false)
        }
        document.addEventListener('keydown', closeOnEscape)
        return () => document.removeEventListener('keydown', closeOnEscape)
    }, [isMenuOpen])

    const closeMenu = () => setIsMenuOpen(false)

    return (
        <header className="landing-header">
            <div className="landing-header__inner">
                <a className="landing-brand" href="#inicio" onClick={closeMenu}>
                    <span className="landing-brand__mark" aria-hidden="true">N</span>
                    NAVAL
                </a>

                <button
                    className="landing-header__toggle"
                    type="button"
                    aria-expanded={isMenuOpen}
                    aria-controls={MENU_ID}
                    aria-label={isMenuOpen ? 'Fechar menu' : 'Abrir menu'}
                    onClick={() => setIsMenuOpen((open) => !open)}
                >
                    <Icon name={isMenuOpen ? 'close' : 'menu'} />
                </button>

                <div id={MENU_ID} className={`landing-header__menu${isMenuOpen ? ' is-open' : ''}`}>
                    <nav aria-label="Seções da página">
                        <ul className="landing-header__links">
                            {NAV_LINKS.map((link) => (
                                <li key={link.href}>
                                    <a href={link.href} onClick={closeMenu}>{link.label}</a>
                                </li>
                            ))}
                        </ul>
                    </nav>
                    <div className="landing-header__actions">
                        <Link className="landing-header__login" to="/login">Entrar</Link>
                        <Link className="ui-button ui-button--primary" to="/register">Testar grátis</Link>
                    </div>
                </div>
            </div>
        </header>
    )
}
