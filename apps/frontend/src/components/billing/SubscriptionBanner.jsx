import { Link } from 'react-router-dom'
import { useBilling } from '../../hooks/useProfile.js'
import { TRIAL_WARNING_DAYS, formatDateOnly, trialDaysLeft } from '../../utils/billing.js'
import './billing.css'

const BILLING_TAB = '/dashboard/settings?tab=billing'

function trialMessage(daysLeft, endDate) {
    if (daysLeft <= 0) return 'Hoje é o último dia do seu teste grátis.'
    const remaining = daysLeft === 1 ? 'falta 1 dia' : `faltam ${daysLeft} dias`
    return `Teste grátis: ${remaining} (até ${formatDateOnly(endDate)}).`
}

// Shown inside the dashboard during a free trial, or while the payment is
// late but still in the grace period.
export default function SubscriptionBanner() {
    const billing = useBilling()

    if (billing?.status === 'trial' && billing.hasAccess) {
        const daysLeft = trialDaysLeft(billing.currentPeriodEnd)
        if (daysLeft === null || daysLeft < 0) return null
        const warning = daysLeft <= TRIAL_WARNING_DAYS
        return (
            <div className={`billing-banner billing-banner--trial${warning ? ' billing-banner--warning' : ''}`} role="status">
                <span>{trialMessage(daysLeft, billing.currentPeriodEnd)} Assine para não perder o acesso; a primeira cobrança fica para o último dia do teste.</span>
                <Link to={BILLING_TAB}>Assinar agora</Link>
            </div>
        )
    }

    if (billing?.status !== 'past_due' || !billing.hasAccess) return null

    return (
        <div className="billing-banner billing-banner--warning" role="status">
            <span>O pagamento da sua assinatura do NAVAL está em atraso. Pague para o painel não ser bloqueado.</span>
            <Link to={BILLING_TAB}>Ver pagamento</Link>
        </div>
    )
}
