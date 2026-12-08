import { useState } from 'react'
import Dialog from '../../../components/ui/Dialog.jsx'
import { MAX_FREE_DAYS, MIN_FREE_DAYS, formatDateOnly, freeDaysOutcome } from '../../../utils/billing.js'

const PRESETS = [7, 15, 30]
const DEFAULT_DAYS = 30
const CUSTOM = 'custom'

function parseDays(choice, customValue) {
    if (choice !== CUSTOM) return choice
    const days = Number(customValue)
    return Number.isInteger(days) && days >= MIN_FREE_DAYS && days <= MAX_FREE_DAYS ? days : null
}

function outcomeText({ kind, date, dropsCharge }) {
    const day = formatDateOnly(date)
    if (kind === 'charge') return `A próxima cobrança no Asaas passa para ${day}. O dono não paga nada até lá.`
    if (kind === 'period') return `O período passa a terminar em ${day}, sem cobrança.`
    return `Teste grátis até ${day}.${dropsCharge ? ' A cobrança aberta no Asaas será cancelada.' : ''}`
}

// Free days picker (e.g. a referral reward): preset or custom number of days,
// previewing what changes for this subscription.
export default function FreeDaysDialog({ subscription, pending, onConfirm, onClose }) {
    const [choice, setChoice] = useState(DEFAULT_DAYS)
    const [customValue, setCustomValue] = useState('')
    const days = parseDays(choice, customValue)
    const customInvalid = choice === CUSTOM && customValue !== '' && days === null

    function handleSubmit(event) {
        event.preventDefault()
        if (days !== null) onConfirm(days)
    }

    return (
        <Dialog title="Dar dias grátis" titleId="admin-free-days-title" onClose={onClose}>
            <form className="admin-free-days" onSubmit={handleSubmit}>
                <p className="admin-free-days__note">Use, por exemplo, para presentear quem indicou um barbeiro que fechou negócio.</p>
                <fieldset className="admin-free-days__presets">
                    <legend>Quantos dias grátis</legend>
                    {PRESETS.map((preset) => (
                        <label key={preset} className="admin-free-days__preset">
                            <input type="radio" name="free-days" checked={choice === preset} onChange={() => setChoice(preset)} />
                            {preset} dias
                        </label>
                    ))}
                    <label className="admin-free-days__preset">
                        <input type="radio" name="free-days" checked={choice === CUSTOM} onChange={() => setChoice(CUSTOM)} />
                        Outro
                    </label>
                </fieldset>

                {choice === CUSTOM && (
                    <label className="admin-free-days__custom">
                        Quantidade de dias
                        <input
                            type="number"
                            inputMode="numeric"
                            min={MIN_FREE_DAYS}
                            max={MAX_FREE_DAYS}
                            step="1"
                            value={customValue}
                            aria-invalid={customInvalid || undefined}
                            aria-describedby={customInvalid ? 'admin-free-days-error' : undefined}
                            onChange={(event) => setCustomValue(event.target.value)}
                        />
                    </label>
                )}
                {customInvalid && (
                    <p id="admin-free-days-error" className="admin-free-days__error" role="alert">Use de {MIN_FREE_DAYS} a {MAX_FREE_DAYS} dias.</p>
                )}

                {days !== null && (
                    <p className="admin-free-days__preview" aria-live="polite">{outcomeText(freeDaysOutcome(subscription, days))}</p>
                )}

                <div className="ui-dialog__actions">
                    <button className="ui-button ui-button--secondary" type="button" onClick={onClose}>Voltar</button>
                    <button className="ui-button ui-button--primary" type="submit" disabled={days === null || pending}>
                        {pending ? 'Aguarde…' : days === null ? 'Dar dias grátis' : `Dar ${days} dias grátis`}
                    </button>
                </div>
            </form>
        </Dialog>
    )
}
