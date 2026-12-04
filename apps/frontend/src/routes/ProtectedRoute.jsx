import { Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth.js";
import LegalGate from "../components/legal/LegalGate.jsx";

const ProtectedRoute = ({ children }) => {
    const { user, loading} = useAuth()

    if(loading){
        return <p className="dashboard-loading" role="status">Carregando...</p>
    }

    if (!user) {
        return <Navigate to="/login" replace />
    }
    return <LegalGate userId={user.id}>{children}</LegalGate>
}

export default ProtectedRoute
