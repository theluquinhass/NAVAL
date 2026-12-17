import { useEffect, useState } from 'react'
import { isStandalone } from '../../utils/device.js'
import { pushErrorText } from '../../utils/pushErrors.js'
import { useToast } from '../ui/feedbackContext.js'
import { enablePush, notificationPermission, pushSupport, syncPushSubscription } from '../../utils/push.js'
import '../billing/billing.css'

// On Android the installed app shares the browser's storage: a "Agora não" in
// the browser must not hide the suggestion in the app.
function dismissedKey() {
    return `naval:push-prompt-dismissed${isStandalone() ? ':app' : ''}`
}

function wasDismissed() {
    try {
        return window.localStorage.getItem(dismissedKey()) === '1'
    } catch {
        return false
    }
}

function rememberDismissed() {
    try {
        window.localStorage.setItem(dismissedKey(), '1')
    } catch {
        // Private mode: the prompt simply comes back next time.
    }
}

// Turns on phone notifications with one tap, until the owner does it on this
// device or says "Agora não". On an iPhone outside the installed app there is
// nothing to turn on: AppPrompts offers the install first.
export default function PushPrompt() {
    const notify = useToast()
    const [support] = useState(() => pushSupport())
    const [permission] = useState(() => notificationPermission())
    const [dismissed, setDismissed] = useState(() => wasDismissed())
    // null while unknown; only asked when this browser can subscribe here.
    const [subscribed, setSubscribed] = useState(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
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

    if (!canAsk || subscribed !== false) return null

    function dismiss() {
        rememberDismissed()
        setDismissed(true)
    }

    async function enable() {
        setBusy(true)
        setError('')
        try {
            await enablePush()
            setSubscribed(true)
            notify('Notificações ativadas. Você recebe um aviso a cada agendamento pelo link.')
        } catch (requestError) {
            setError(pushErrorText(requestError, 'Não foi possível ativar as notificações. Tente de novo.'))
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="billing-banner billing-banner--trial push-prompt" role="status">
            <span>{error || 'Receba os agendamentos novos no celular, mesmo com o NAVAL fechado.'}</span>
            <span className="push-prompt__actions">
                <button type="button" className="push-prompt__action" onClick={enable} disabled={busy}>{busy ? 'Ativando...' : 'Ativar notificações'}</button>
                <button type="button" className="push-prompt__dismiss" onClick={dismiss}>Agora não</button>
            </span>
        </div>
    )
}
