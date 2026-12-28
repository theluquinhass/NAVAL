import { useState } from 'react'
import { createReferral } from '../../../services/adminApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'

export default function CreateReferralForm({ onCreated }) {
    const [name, setName] = useState('')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    async function handleSubmit(event) {
        event.preventDefault()
        setSaving(true)
        setError('')
        try {
            onCreated(await createReferral(name.trim()))
            setName('')
        } catch (err) {
            setError(getErrorMessage(err, 'Não foi possível criar o link.'))
        } finally {
            setSaving(false)
        }
    }

    return (
        <form className="admin-panel admin-referral-form" onSubmit={handleSubmit}>
            <label htmlFor="referral-name">Quem vai indicar</label>
            <div className="admin-referral-form__row">
                <input
                    id="referral-name"
                    type="text"
                    value={name}
                    maxLength={80}
                    placeholder="Ex.: João da distribuidora"
                    aria-describedby="referral-name-hint"
                    onChange={(event) => { setName(event.target.value); setError('') }}
                    required
                />
                <button type="submit" className="ui-button ui-button--primary" disabled={saving || !name.trim()}>
                    {saving ? 'Criando…' : 'Criar link'}
                </button>
            </div>
            <p id="referral-name-hint" className="admin-muted">O nome aparece no endereço do link, que é público. Evite sobrenome e telefone.</p>
            {error && <p className="admin-feedback admin-feedback--error" role="alert">{error}</p>}
        </form>
    )
}
