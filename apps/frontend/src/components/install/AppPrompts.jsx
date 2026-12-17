import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import PushPrompt from '../notifications/PushPrompt.jsx'
import '../billing/billing.css'

// One suggestion at a time: first install the app, then turn on notifications.
// After answering the first, the second waits for the next visit.
export default function AppPrompts({ app }) {
    const { pathname, search } = useLocation()
    const [answered, setAnswered] = useState(false)
    const onNotifications = pathname === '/dashboard/settings' && search.includes('tab=notifications')
    if (onNotifications) return null
    if (!app.invite) return answered ? null : <PushPrompt />

    return (
        <div className="billing-banner billing-banner--trial push-prompt" role="status">
            <span>Use o NAVAL como app: ícone no celular, tela cheia e aviso de agendamento novo.</span>
            <span className="push-prompt__actions">
                <button type="button" className="push-prompt__action" onClick={() => { setAnswered(true); app.install() }}>Instalar app</button>
                <button type="button" className="push-prompt__dismiss" onClick={() => { setAnswered(true); app.dismiss() }}>Agora não</button>
            </span>
        </div>
    )
}
