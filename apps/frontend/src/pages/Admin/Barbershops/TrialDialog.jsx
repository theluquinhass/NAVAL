import { useState } from 'react'
import Dialog from '../../../components/ui/Dialog.jsx'
import { MAX_TRIAL_DAYS, MIN_TRIAL_DAYS, formatDateOnly, trialEndDate } from '../../../utils/billing.js'

const PRESETS = [7, 14, 30]
const DEFAULT_DAYS = 30
const CUSTOM = 'custom'

function parseDays(choice, customValue) {
    if (choice !== CUSTOM) return choice
    const days = Number(customValue)
    return Number.isInteger(days) && days >= MIN_TRIAL_DAYS && days <= MAX_TRIAL_DAYS ? days : null
}

// Free trial picker: preset or custom number of days, previewing the last free day.
export default function TrialDialog({ status, pending, onConfirm, onClose }) {
    const [choice, setChoice] = useState(DEFAULT_DAYS)
    const [customValue, setCustomValue] = useState('')
    const days = parseDays(choice, customValue)
    const customInvalid = choice === CUSTOM && customValue !== '' && days === null

    function handleSubmit(event) {
        event.preventDefault()
        if (days !== null) onConfirm(days)
    }

    return (
        <Dialog title="Dar teste grátis" titleId="admin-trial-title" onClose={onClose}>
            <form className="admin-trial" onSubmit={handleSubmit}>
                <fieldset className="admin-trial__presets">
                    <legend>Duração do teste</legend>
                    {PRESETS.map((preset) => (
                        <label key={preset} className="admin-trial__preset">
                            <input type="radio" name="trial-days" checked={choice === preset} onChange={() => setChoice(preset)} />
                            {preset} dias
                        </label>
                    ))}
                    <label className="admin-trial__preset">
                        <input type="radio" name="trial-days" checked={choice === CUSTOM} onChange={() => setChoice(CUSTOM)} />
                        Outro
                    </label>
                </fieldset>

                {choice === CUSTOM && (
                    <label className="admin-trial__custom">
                        Quantidade de dias
                        <input
                            type="number"
                            inputMode="numeric"
                            min={MIN_TRIAL_DAYS}
                            max={MAX_TRIAL_DAYS}
                            step="1"
                            value={customValue}
                            aria-invalid={customInvalid || undefined}
                            aria-describedby={customInvalid ? 'admin-trial-error' : undefined}
                            onChange={(event) => setCustomValue(event.target.value)}
                        />
                    </label>
                )}
                {customInvalid && (
                    <p id="admin-trial-error" className="admin-trial__error" role="alert">Use de {MIN_TRIAL_DAYS} a {MAX_TRIAL_DAYS} dias.</p>
                )}

                {days !== null && (
                    <p className="admin-trial__preview" aria-live="polite">Acesso liberado até {formatDateOnly(trialEndDate(days))}.</p>
                )}
                <p className="admin-trial__note">
                    Depois dessa data, a barbearia precisa assinar para continuar usando o painel e a página de agendamento.
                    {status === 'exempt' && ' Isso tira a isenção da barbearia.'}
                    {status === 'trial' && ' O novo prazo substitui o teste atual.'}
                </p>

                <div className="ui-dialog__actions">
                    <button className="ui-button ui-button--secondary" type="button" onClick={onClose}>Voltar</button>
                    <button className="ui-button ui-button--primary" type="submit" disabled={days === null || pending}>
                        {pending ? 'Aguarde…' : 'Liberar teste grátis'}
                    </button>
                </div>
            </form>
        </Dialog>
    )
}
