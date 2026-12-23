import { useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.js'
import { useProfile } from '../../hooks/useProfile.js'
import { supabase } from '../../lib/supabase.js'
import { supportWhatsappUrl } from '../../utils/support.js'
import Icon from '../ui/Icon.jsx'

const SETTINGS_PATHS = ['/dashboard/settings', '/dashboard/business']

const groups = [
    { title: null, items: [{ label: 'Início', icon: 'dashboard', to: '/dashboard' }] },
    { title: 'Atendimento', items: [
        { label: 'Agenda', icon: 'calendar', to: '/dashboard/agenda' },
        { label: 'Clientes', icon: 'users', to: '/dashboard/customers' }
    ] },
    { title: 'Barbearia', items: [
        { label: 'Serviços', icon: 'scissors', to: '/dashboard/services' },
        { label: 'Horários', icon: 'clock', to: '/dashboard/working-hours' },
        { label: 'Bloqueios', icon: 'closeCircle', to: '/dashboard/schedule-blocks' },
        { label: 'Financeiro', icon: 'wallet', to: '/dashboard/finance' },
        { label: 'Personalização', icon: 'palette', to: '/dashboard/personalization' }
    ] },
    { title: 'Produtos', requiresProducts: true, items: [
        { label: 'Estoque', icon: 'box', to: '/dashboard/products' },
        { label: 'Movimentações', icon: 'swap', to: '/dashboard/products/movements' },
        { label: 'Vendas e compras', icon: 'receipt', to: '/dashboard/products/finance' }
    ] }
]

function linkClass(isActive) {
    return `dashboard-sidebar__link${isActive ? ' dashboard-sidebar__link--active' : ''}`
}

export default function Sidebar({ isMobile, isOpen, onClose, sidebarRef, firstLinkRef, agendaBadge = 0, onInstall }) {
    const profile = useProfile()
    const { user, signOut } = useAuth() ?? {}
    const navigate = useNavigate()
    const [signingOut, setSigningOut] = useState(false)
    // UX only: the API answers 403 to non-admins on every /admin route.
    const isAdmin = user?.app_metadata?.role === 'admin'
    const { pathname } = useLocation()
    const visibleGroups = groups.filter((group) => !group.requiresProducts || profile?.sellsProducts)
    const settingsActive = SETTINGS_PATHS.includes(pathname)

    // Leaving must always work: if the global sign out cannot reach Supabase
    // (offline), end the session on this device anyway.
    async function handleSignOut() {
        setSigningOut(true)
        onClose?.()
        const { error } = await signOut()
        if (error) await supabase.auth.signOut({ scope: 'local' })
        navigate('/login', { replace: true })
    }

    return (
        <aside
            id="naval-dashboard-sidebar"
            ref={sidebarRef}
            className={`dashboard-sidebar${isOpen ? ' dashboard-sidebar--open' : ''}`}
            aria-label="Navegação do NAVAL"
            aria-hidden={isMobile ? !isOpen : undefined}
            inert={isMobile && !isOpen}
            tabIndex={-1}
        >
            <div className="dashboard-sidebar__heading">
                <span className="dashboard-sidebar__brand">
                    <span className="dashboard-sidebar__mark" aria-hidden="true">N</span>
                    <span className="dashboard-sidebar__brand-text">
                        <strong>NAVAL</strong>
                        {profile?.name && <small>{profile.name}</small>}
                    </span>
                </span>
                <button type="button" className="dashboard-sidebar__close" aria-label="Fechar navegação" onClick={onClose}>
                    <Icon name="close" />
                </button>
            </div>

            <nav className="dashboard-sidebar__nav" aria-label="Navegação principal">
                {visibleGroups.map((group, groupIndex) => (
                    <section className="dashboard-sidebar__group" key={group.title ?? 'main'} aria-label={group.title ?? 'Principal'}>
                        {group.title && <h2 className="dashboard-sidebar__group-title">{group.title}</h2>}
                        <div className="dashboard-sidebar__group-items">
                            {group.items.map((item, itemIndex) => {
                                // New link bookings since the owner last opened the Agenda.
                                const badge = item.to === '/dashboard/agenda' ? agendaBadge : 0
                                return (
                                    <NavLink
                                        key={item.to}
                                        ref={groupIndex === 0 && itemIndex === 0 ? firstLinkRef : undefined}
                                        to={item.to}
                                        end
                                        className={({ isActive }) => linkClass(isActive)}
                                        onClick={onClose}
                                        aria-label={badge > 0 ? `${item.label}, ${badge} ${badge === 1 ? 'agendamento novo' : 'agendamentos novos'}` : undefined}
                                    >
                                        <Icon name={item.icon} className="dashboard-sidebar__icon" /><span>{item.label}</span>
                                        {badge > 0 && <span className="dashboard-sidebar__badge" aria-hidden="true">{badge > 9 ? '9+' : badge}</span>}
                                    </NavLink>
                                )
                            })}
                        </div>
                    </section>
                ))}
            </nav>

            <div className="dashboard-sidebar__footer">
                {profile?.slug && (
                    <a
                        className="dashboard-sidebar__link"
                        href={`/book/${encodeURIComponent(profile.slug)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        <Icon name="external" className="dashboard-sidebar__icon" />
                        <span>Minha página de agendamento</span>
                    </a>
                )}
                {onInstall && (
                    <button type="button" className="dashboard-sidebar__link dashboard-sidebar__install" onClick={() => { onClose?.(); onInstall() }}>
                        <Icon name="download" className="dashboard-sidebar__icon" /><span>Instalar o app</span>
                    </button>
                )}
                <NavLink
                    to="/dashboard/settings"
                    className={() => linkClass(settingsActive)}
                    aria-current={settingsActive ? 'page' : undefined}
                    onClick={onClose}
                >
                    <Icon name="settings" className="dashboard-sidebar__icon" /><span>Configurações</span>
                </NavLink>
                <a
                    className="dashboard-sidebar__link"
                    href={supportWhatsappUrl({
                        barbershop: profile?.name,
                        slug: profile?.slug,
                        email: user?.email,
                        origin: window.location.origin
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Falar com o suporte do NAVAL pelo WhatsApp"
                    onClick={onClose}
                >
                    <Icon name="whatsapp" className="dashboard-sidebar__icon" /><span>Suporte</span>
                </a>
                {isAdmin && (
                    <NavLink to="/admin/barbershops" className={({ isActive }) => linkClass(isActive)} onClick={onClose}>
                        <Icon name="users" className="dashboard-sidebar__icon" /><span>Admin</span>
                    </NavLink>
                )}
                <button
                    type="button"
                    className="dashboard-sidebar__link dashboard-sidebar__signout"
                    disabled={signingOut}
                    onClick={handleSignOut}
                >
                    <Icon name="logout" className="dashboard-sidebar__icon" />
                    <span>{signingOut ? 'Saindo...' : 'Sair da conta'}</span>
                </button>
            </div>
        </aside>
    )
}
