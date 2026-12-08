import { useState } from 'react'
import Dialog from '../../../components/ui/Dialog.jsx'
import Icon from '../../../components/ui/Icon.jsx'
import { changePlan } from '../../../services/billingApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { PLAN_CHANGE_ERROR_MESSAGES, PLANS, formatBrl, formatDateOnly, planMonthlyLabel, planOf, planPriceLabel } from '../../../utils/billing.js'

// Switches the plan from the next charge on: nothing is charged or refunded now.
export default function PlanChangeDialog({ details, onChanged, onClose }) {
    const current = planOf(details.plan).id
    const options = PLANS.filter((plan) => plan.id !== current)
    const [plan, setPlan] = useState(options[0].id)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const chosen = planOf(plan)

    async function handleConfirm() {
        setSaving(true)
        setError('')
        try {
            const updated = await changePlan(plan)
            onChanged(updated, chosen)
        } catch (requestError) {
            setError(getErrorMessage(requestError, 'Não foi possível trocar o plano.', PLAN_CHANGE_ERROR_MESSAGES))
            setSaving(false)
        }
    }

    return (
        <Dialog title="Trocar de plano" titleId="billing-plan-title" onClose={onClose}>
            <p>Hoje você está no plano <strong>{planOf(current).label.toLowerCase()}</strong> ({planPriceLabel(current)}).</p>
            <fieldset className="subscribe-form__plans">
                <legend>Novo plano</legend>
                {options.map((option) => (
                    <label key={option.id} className="subscribe-plan">
                        <input type="radio" name="billing-new-plan" value={option.id} checked={plan === option.id} onChange={() => setPlan(option.id)} />
                        <span className="subscribe-plan__body">
                            <strong>{option.label}</strong>
                            <span className="subscribe-plan__price">{planPriceLabel(option.id)}</span>
                            {option.months > 1 && <small>{planMonthlyLabel(option.id)}</small>}
                        </span>
                    </label>
                ))}
            </fieldset>
            <p>
                Nada é cobrado nem devolvido agora. O período já pago continua igual, e a próxima cobrança
                {details.currentPeriodEnd ? `, em ${formatDateOnly(details.currentPeriodEnd)},` : ''} já vem no plano novo:
                {' '}<strong>{formatBrl(chosen.price)}</strong>, renovando {chosen.renews}.
            </p>
            {error && <p className="ui-alert" role="alert"><Icon name="alert" />{error}</p>}
            <div className="ui-dialog__actions">
                <button className="ui-button ui-button--secondary" type="button" onClick={onClose}>Manter plano atual</button>
                <button className="ui-button ui-button--primary" type="button" disabled={saving} onClick={handleConfirm}>
                    {saving ? 'Trocando...' : `Trocar para o ${chosen.label.toLowerCase()}`}
                </button>
            </div>
        </Dialog>
    )
}
