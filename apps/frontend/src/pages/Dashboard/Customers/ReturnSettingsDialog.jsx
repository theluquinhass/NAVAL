import { useEffect, useState } from 'react'
import Dialog from '../../../components/ui/Dialog.jsx'
import Icon from '../../../components/ui/Icon.jsx'
import { useProfile } from '../../../hooks/useProfile.js'
import { getReturnReminderSettings, updateReturnReminderSettings } from '../../../services/profileApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import ReminderTemplatePicker from './ReminderTemplatePicker.jsx'
import { bookingLink } from './returnReminder.js'
import { CUSTOM_TEMPLATE_ID, DEFAULT_OPT_OUT_NOTICE, ensureLink, matchPreset, presetTemplates, unknownField } from './reminderTemplates.js'

const MAX_TEMPLATE_LENGTH = 600
const SAMPLE_CUSTOMER = 'João Silva'

function validate(days, template, isCustom) {
    const interval = Number(days)
    if (!Number.isInteger(interval) || interval < 1 || interval > 365) return 'O prazo deve ser um número inteiro de 1 a 365 dias.'
    if (!isCustom) return ''
    if (!template.trim()) return 'Escreva a sua mensagem ou escolha um modelo pronto.'
    const invalid = unknownField(template)
    if (invalid) return `“${invalid}” não é preenchido automaticamente. Apague e use os botões de inserir.`
    if (ensureLink(template).length > MAX_TEMPLATE_LENGTH) return `A mensagem deve ter no máximo ${MAX_TEMPLATE_LENGTH} caracteres, contando o link.`
    return ''
}

export default function ReturnSettingsDialog({ onClose, onSaved }) {
    const profile = useProfile()
    const [state, setState] = useState('loading')
    const [defaultTemplate, setDefaultTemplate] = useState('')
    const [optOutNotice, setOptOutNotice] = useState(DEFAULT_OPT_OUT_NOTICE)
    const [days, setDays] = useState('30')
    const [selectedId, setSelectedId] = useState('amigavel')
    const [customText, setCustomText] = useState('')
    const [error, setError] = useState('')

    const presets = presetTemplates(defaultTemplate)

    useEffect(() => {
        let active = true
        getReturnReminderSettings()
            .then((settings) => {
                if (!active) return
                const current = settings.reminderTemplate ?? settings.defaultTemplate
                const matched = matchPreset(current, presetTemplates(settings.defaultTemplate))
                setDefaultTemplate(settings.defaultTemplate)
                if (settings.optOutNotice) setOptOutNotice(settings.optOutNotice)
                setDays(String(settings.returnIntervalDays))
                setSelectedId(matched)
                setCustomText(matched === CUSTOM_TEMPLATE_ID ? current : '')
                setState('ready')
            })
            .catch((requestError) => {
                if (!active) return
                setError(getErrorMessage(requestError, 'Não foi possível carregar as configurações.'))
                setState('load-error')
            })
        return () => { active = false }
    }, [])

    function handleSelect(id) {
        if (id === CUSTOM_TEMPLATE_ID && !customText.trim()) {
            // Start the custom message from the model the owner was looking at.
            const base = presets.find((preset) => preset.id === selectedId) ?? presets[0]
            setCustomText(base.template)
        }
        setSelectedId(id)
        setError('')
    }

    async function handleSubmit(event) {
        event.preventDefault()
        const isCustom = selectedId === CUSTOM_TEMPLATE_ID
        const chosen = isCustom ? customText : presets.find((preset) => preset.id === selectedId).template
        const validationError = validate(days, chosen, isCustom)
        if (validationError) {
            setError(validationError)
            return
        }
        setState('saving')
        setError('')
        try {
            const template = ensureLink(chosen)
            const saved = await updateReturnReminderSettings({
                returnIntervalDays: Number(days),
                reminderTemplate: template === defaultTemplate.trim() ? null : template
            })
            onSaved(saved)
        } catch (requestError) {
            setError(getErrorMessage(requestError, 'Não foi possível salvar as configurações.'))
            setState('ready')
        }
    }

    const sample = {
        name: SAMPLE_CUSTOMER,
        barbershop: profile?.name,
        days: Number(days) || 30,
        link: bookingLink(profile?.slug)
    }

    return (
        <Dialog title="Aviso de retorno" titleId="return-settings-title" onClose={onClose} wide>
            {state === 'loading' && <p role="status">Carregando configurações...</p>}
            {state === 'load-error' && <p className="ui-alert" role="alert"><Icon name="alert" />{error}</p>}
            {(state === 'ready' || state === 'saving') && (
                <form className="return-settings" onSubmit={handleSubmit}>
                    <div className="reminder-dialog__field">
                        <label htmlFor="return-interval">Chamar o cliente depois de quantos dias sem voltar?</label>
                        <div className="return-settings__days">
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
                            <span aria-hidden="true">dias</span>
                        </div>
                        <small id="return-interval-hint">Passado esse prazo, o cliente aparece em “Para chamar”.</small>
                    </div>
                    <ReminderTemplatePicker
                        presets={presets}
                        selectedId={selectedId}
                        customText={customText}
                        sample={sample}
                        optOutNotice={optOutNotice}
                        onSelect={handleSelect}
                        onCustomChange={(text) => { setCustomText(text); setError('') }}
                    />
                    {error && <p className="ui-alert" role="alert"><Icon name="alert" />{error}</p>}
                    <div className="ui-dialog__actions">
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
