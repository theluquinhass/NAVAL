import { useState } from 'react'
import { useToast } from '../../../components/ui/feedbackContext.js'
import { setReferralActive } from '../../../services/adminApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { referralUrl } from '../../../utils/referral.js'

/** Copy and turn on/off buttons of one referral link. */
export default function ReferralLinkActions({ link, onChange }) {
    const notify = useToast()
    const [saving, setSaving] = useState(false)

    async function handleCopy() {
        const url = referralUrl(link.code)
        try {
            await navigator.clipboard.writeText(url)
            notify('Link copiado!')
        } catch {
            notify(`Não foi possível copiar. Copie manualmente: ${url}`, { tone: 'error' })
        }
    }

    async function handleToggle() {
        setSaving(true)
        try {
            const updated = await setReferralActive(link.id, !link.active)
            onChange(updated)
            notify(updated.active ? 'Link ativado.' : 'Link desativado. Novos cadastros por ele não contam mais.')
        } catch (error) {
            notify(getErrorMessage(error, 'Não foi possível alterar o link.'), { tone: 'error' })
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="admin-row-actions">
            <button type="button" className="admin-action-btn admin-action-btn--neutral" aria-label={`Copiar link de ${link.name}`} onClick={handleCopy}>Copiar link</button>
            <button
                type="button"
                className={`admin-action-btn admin-action-btn--${link.active ? 'warning' : 'success'}`}
                aria-label={`${link.active ? 'Desativar' : 'Ativar'} link de ${link.name}`}
                disabled={saving}
                onClick={handleToggle}
            >
                {link.active ? 'Desativar' : 'Ativar'}
            </button>
        </div>
    )
}
