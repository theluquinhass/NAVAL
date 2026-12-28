import { NavLink } from 'react-router-dom'

const TABS = [
    { to: '/admin/barbershops', label: 'Clientes' },
    { to: '/admin/referrals', label: 'Indicações' }
]

export default function AdminTabs() {
    return (
        <nav className="admin-tabs" aria-label="Seções do admin">
            {TABS.map((tab) => (
                <NavLink key={tab.to} to={tab.to} className={({ isActive }) => `admin-tabs__link${isActive ? ' admin-tabs__link--active' : ''}`}>
                    {tab.label}
                </NavLink>
            ))}
        </nav>
    )
}
