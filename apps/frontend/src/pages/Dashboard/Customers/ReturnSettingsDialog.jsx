import { useEffect, useState } from 'react'
import Dialog from '../../../components/ui/Dialog.jsx'
import Icon from '../../../components/ui/Icon.jsx'
import { useProfile } from '../../../hooks/useProfile.js'
import { getReturnReminderSettings, updateReturnReminderSettings } from '../../../services/profileApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { bookingLink, renderReminderMessage } from './returnReminder.js'

const MAX_TEMPLATE_LENGTH = 600

function validate(days, template) {
    const interval = Number(days)
    if (!Number.isInteger(interval) || interval < 1 || interval > 365) return 'O prazo deve ser um número inteiro de 1 a 365 dias.'
    if (!template.trim()) return 'Escreva a mensagem padrão.'
    if (!template.includes('{link}')) return 'A mensagem precisa conter {link} para o cliente conseguir agendar.'
    return ''
}

export default function ReturnSettingsDialog({ onClose, onSaved }) {
    const profile = useProfile()
    const [state, setState] = useState('loading')
    const [defaultTemplate, setDefaultTemplate] = useState('')
    const [days, setDays] = useState('30')
    const [template, setTemplate] = useState('')
    const [error, setError] = useState('')

    useEffect(() => {
        let active = true
        getReturnReminderSettings()
            .then((settings) => {
                if (!active) return
                setDefaultTemplate(settings.defaultTemplate)
                setDays(String(settings.returnIntervalDays))
                setTemplate(settings.reminderTemplate ?? settings.defaultTemplate)
                setState('ready')
            })
            .catch((requestError) => {
                if (!active) return
                setError(getErrorMessage(requestError, 'Não foi possível carregar as configurações.'))
                setState('load-error')
            })
        return () => { active = false }
    }, [])

    async function handleSubmit(event) {
        event.preventDefault()
        const validationError = validate(days, template)
        if (validationError) {
            setError(validationError)
            return
        }
        setState('saving')
        setError('')
        try {
            const trimmed = template.trim()
            const saved = await updateReturnReminderSettings({
                returnIntervalDays: Number(days),
                reminderTemplate: trimmed === defaultTemplate ? null : trimmed
            })
            onSaved(saved)
        } catch (requestError) {
            setError(getErrorMessage(requestError, 'Não foi possível salvar as configurações.'))
            setState('ready')
        }
    }

    const preview = renderReminderMessage(template, {
        name: 'Ana Souza',
        barbershop: profile?.name,
        days: Number(days) || 30,
        link: bookingLink(profile?.slug)
    })

    return (
        <Dialog title="Aviso de retorno" titleId="return-settings-title" onClose={onClose} wide>
            {state === 'loading' && <p role="status">Carregando configurações...</p>}
            {state === 'load-error' && <p className="ui-alert" role="alert"><Icon name="alert" />{error}</p>}
            {(state === 'ready' || state === 'saving') && (
                <form className="return-settings" onSubmit={handleSubmit}>
                    <div className="reminder-dialog__field">
                        <label htmlFor="return-interval">Prazo de retorno (dias)</label>
                        <input
                            id="return-interval"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={365}
                            step={1}
                            value={days}
                            onChange={(event) => { setDays(event.target.value); setError('') }}
                            aria-describedby="return-interval-hint"
                        />
                        <small id="return-interval-hint">Depois desse prazo sem voltar, o cliente aparece em “Para chamar”.</small>
                    </div>
                    <div className="reminder-dialog__field">
                        <label htmlFor="return-template">Mensagem padrão</label>
                        <textarea
                            id="return-template"
                            rows={5}
                            maxLength={MAX_TEMPLATE_LENGTH}
                            value={template}
                            onChange={(event) => { setTemplate(event.target.value); setError('') }}
                            aria-describedby="return-template-hint"
                        />
                        <small id="return-template-hint">
                            Use {'{nome}'}, {'{negocio}'}, {'{dias}'} e {'{link}'} (obrigatório). {template.length}/{MAX_TEMPLATE_LENGTH}
                        </small>
                    </div>
                    <div className="return-settings__preview" aria-live="polite">
                        <span>Prévia</span>
                        <p>{preview}</p>
                    </div>
                    {error && <p className="ui-alert" role="alert"><Icon name="alert" />{error}</p>}
                    <div className="ui-dialog__actions">
                        <button type="button" className="ui-button ui-button--ghost" onClick={() => { setTemplate(defaultTemplate); setError('') }}>
                            Restaurar mensagem padrão
                        </button>
                        <button type="button" className="ui-button ui-button--secondary" onClick={onClose}>Cancelar</button>
                        <button type="submit" className="ui-button ui-button--primary" disabled={state === 'saving'}>
                            {state === 'saving' ? 'Salvando...' : 'Salvar'}
                        </button>
                    </div>
                </form>
            )}
        </Dialog>
    )
}
