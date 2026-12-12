import { useCallback, useEffect, useMemo, useState } from "react";
import { AuthContext } from "./authContext.js";
import { supabase } from "../lib/supabase";
import { RESET_PASSWORD_PATH } from "../routes/authPaths.js";
import { disablePushOnLogout } from "../utils/push.js";

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null)
    const [session, setSession] = useState(null)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        const setData = async () => {
            try {
                const { data: { session }, error } = await supabase.auth.getSession()
                if (error) throw error
                setSession(session)
                setUser(session?.user ?? null)
            } catch (error) {
                console.error("Erro ao buscar sessao", error.message)
                setSession(null)
                setUser(null)
            } finally {
                setLoading(false)
            }
        }

        const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
            setSession(session)
            setUser(session?.user ?? null)
            // A recovery link that landed elsewhere (e.g. the Site URL when the
            // redirect is not allowed in Supabase) still has to set the password.
            if (event === 'PASSWORD_RECOVERY' && window.location.pathname !== RESET_PASSWORD_PATH) {
                window.location.replace(RESET_PASSWORD_PATH)
            }
        })

        setData()

        return () => {
            listener.subscription.unsubscribe()
        }
    }, [])

    // A shared or borrowed phone must stop receiving this account's bookings.
    const signOut = useCallback(async () => {
        await disablePushOnLogout()
        return supabase.auth.signOut()
    }, [])

    const value = useMemo(() => ({
        session,
        user,
        loading,
        signOut,
    }), [session, user, loading, signOut])

    return (
        <AuthContext.Provider value={value}>
            {!loading && children}
        </AuthContext.Provider>
    )
}
