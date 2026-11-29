import { Link } from 'react-router-dom'
import { useBilling } from '../../hooks/useProfile.js'
import './billing.css'

// Shown inside the dashboard while the payment is late but still in the grace period.
export default function SubscriptionBanner() {
    const billing = useBilling()
    if (billing?.status !== 'past_due' || !billing.hasAccess) return null

    return (
        <div className="billing-banner" role="status">
            <span>Sua mensalidade do NAVAL está em atraso. Pague para o painel não ser bloqueado.</span>
            <Link to="/dashboard/settings?tab=billing">Ver pagamento</Link>
        </div>
    )
}
