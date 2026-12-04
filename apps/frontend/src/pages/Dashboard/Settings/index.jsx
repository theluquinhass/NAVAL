import { useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import BusinessPanel from './BusinessPanel.jsx'
import AccountPanel from './AccountPanel.jsx'
import PreferencesPanel from './PreferencesPanel.jsx'
import BillingPanel from './BillingPanel.jsx'
import DataPanel from './DataPanel.jsx'
import '../management.css'
import './settings.css'
import NotificationsPanel from './NotificationsPanel.jsx'

const TABS = [
    { id: 'business', label: 'Meu negócio', path: '/dashboard/settings' },
    { id: 'account', label: 'Conta e segurança', path: '/dashboard/settings?tab=account' },
    { id: 'billing', label: 'Assinatura', path: '/dashboard/settings?tab=billing' },
    { id: 'notifications', label: 'Notificações', path: '/dashboard/settings?tab=notifications' },
    { id: 'preferences', label: 'Preferências', path: '/dashboard/settings?tab=preferences' },
    { id: 'data', label: 'Seus dados', path: '/dashboard/settings?tab=data' }
]

function activeTabFrom(location) {
    // /dashboard/business is kept as an alias of the "Meu negócio" tab.
    if (location.pathname === '/dashboard/business') return 'business'
    const requested = new URLSearchParams(location.search).get('tab')
    return TABS.some((tab) => tab.id === requested) ? requested : 'business'
}

export default function Settings() {
    const location = useLocation()
    const navigate = useNavigate()
    const tabRefs = useRef({})

    const activeTab = activeTabFrom(location)

    function selectTab(tabId) {
        navigate(TABS.find((tab) => tab.id === tabId)?.path || '/dashboard/settings', { replace: true })
    }

    function handleTabKeyDown(event, index) {
        const keys = {
            ArrowRight: (index + 1) % TABS.length,
            ArrowLeft: (index - 1 + TABS.length) % TABS.length,
            Home: 0,
            End: TABS.length - 1
        }
        const nextIndex = keys[event.key]
        if (nextIndex === undefined) return

        event.preventDefault()
        const nextTab = TABS[nextIndex]
        selectTab(nextTab.id)
        tabRefs.current[nextTab.id]?.focus()
    }

    return (
        <main className="dashboard-management settings-page">
            <header className="dashboard-management__header">
                <p className="dashboard-eyebrow">Sistema</p>
                <h1>Configurações</h1>
                <p>Dados da barbearia, seu link de agendamento, sua conta, a assinatura, as preferências do painel e os seus dados.</p>
            </header>

            <div className="settings__tabs" role="tablist" aria-label="Seções de configuração">
                {TABS.map((tab, index) => (
                    <button
                        key={tab.id}
                        ref={(element) => { tabRefs.current[tab.id] = element }}
                        id={`settings-tab-${tab.id}`}
                        className={`settings__tab${activeTab === tab.id ? ' settings__tab--active' : ''}`}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab.id}
                        aria-controls={`settings-panel-${tab.id}`}
                        tabIndex={activeTab === tab.id ? 0 : -1}
                        onClick={() => selectTab(tab.id)}
                        onKeyDown={(event) => handleTabKeyDown(event, index)}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            <BusinessPanel activeTab={activeTab} />
            <AccountPanel activeTab={activeTab} />
            <BillingPanel activeTab={activeTab} />
            <NotificationsPanel activeTab={activeTab} />
            <PreferencesPanel activeTab={activeTab} />
            <DataPanel activeTab={activeTab} />
        </main>
    )
}
