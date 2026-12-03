// Password recovery routes. RESET_PASSWORD_PATH must also be listed in the
// Supabase Auth "Redirect URLs" (with the site origin) or the link falls back
// to the Site URL, where AuthProvider forwards it here.
export const FORGOT_PASSWORD_PATH = '/recuperar-senha'
export const RESET_PASSWORD_PATH = '/redefinir-senha'

export function resetPasswordRedirectUrl() {
    return `${window.location.origin}${RESET_PASSWORD_PATH}`
}
