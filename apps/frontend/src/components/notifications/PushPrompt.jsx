import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { notificationPermission, pushSupport, syncPushSubscription } from '../../utils/push.js'
import '../billing/billing.css'

const DISMISSED_KEY = 'naval:push-prompt-dismissed'
const SETTINGS_PATH = '/dashboard/settings?tab=notifications'

function wasDismissed() {
    try {
        return window.localStorage.getItem(DISMISSED_KEY) === '1'
    } catch {
        return false
    }
}

function rememberDismissed() {
    try {
        window.localStorage.setItem(DISMISSED_KEY, '1')
    } catch {
        // Private mode: the prompt simply comes back next time.
    }
}

// Suggests turning on phone notifications until the owner does it on this
// device or says "Agora não". Hidden on the notifications settings itself.
export default function PushPrompt() {
    const location = useLocation()
    const [support] = useState(() => pushSupport())
    const [permission] = useState(() => notificationPermission())
    const [dismissed, setDismissed] = useState(() => wasDismissed())
    // null while unknown; only asked when this browser can subscribe here.
    const [subscribed, setSubscribed] = useState(null)
    const canAsk = support === 'ready' && permission !== 'denied' && !dismissed

    useEffect(() => {
        if (!canAsk) return undefined
        let active = true
        // Also re-saves an existing subscription, keeping the server in sync.
        syncPushSubscription()
            .then((subscription) => { if (active) setSubscribed(Boolean(subscription)) })
            .catch(() => { /* No prompt when the browser cannot tell. */ })
        return () => { active = false }
    }, [canAsk])

    const onSettings = location.pathname === '/dashboard/settings' && location.search.includes('tab=notifications')
    const visible = !dismissed && !onSettings && (support === 'ios-install' || (canAsk && subscribed === false))
    if (!visible) return null

    function dismiss() {
        rememberDismissed()
        setDismissed(true)
    }

    return (
        <div className="billing-banner billing-banner--trial push-prompt" role="status">
            <span>Receba os agendamentos novos no celular, mesmo com o painel fechado.</span>
            <span className="push-prompt__actions">
                <Link to={SETTINGS_PATH}>Ativar notificações</Link>
                <button type="button" className="push-prompt__dismiss" onClick={dismiss}>Agora não</button>
            </span>
        </div>
    )
}
