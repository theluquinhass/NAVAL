import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth.js'

// Checks app_metadata.role === 'admin' from the Supabase session.
// UX gate only: the backend enforces 403 on every /admin/* request.
export default function AdminRoute({ children }) {
    const { user, loading } = useAuth()

    if (loading) {
        return <p className="dashboard-loading" role="status">Carregando...</p>
    }

    if (!user) {
        return <Navigate to="/login" replace />
    }

    if (user.app_metadata?.role !== 'admin') {
        return <Navigate to="/dashboard" replace />
    }

    return <>{children}</>
}
