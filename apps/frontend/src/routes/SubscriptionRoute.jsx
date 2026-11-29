import { Navigate } from 'react-router-dom'
import { useBilling } from '../hooks/useProfile.js'

// Sends an owner without access (unpaid, grace over, cancellation finished)
// to the subscription page. UX only: the API answers 402 anyway.
export default function SubscriptionRoute({ children }) {
    const billing = useBilling()
    if (billing && !billing.hasAccess) return <Navigate to="/assinatura" replace />
    return children
}
