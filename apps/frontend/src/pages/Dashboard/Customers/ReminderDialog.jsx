import { useEffect, useState } from 'react'
import Dialog from '../../../components/ui/Dialog.jsx'
import Icon from '../../../components/ui/Icon.jsx'
import { useProfile } from '../../../hooks/useProfile.js'
import { getCustomerDetails, recordCustomerReminder } from '../../../services/customersApi.js'
import { getReturnReminderSettings } from '../../../services/profileApi.js'
import { getErrorMessage, newIdempotencyKey } from '../../../utils/dashboard.js'
import { bookingLink, renderReminderMessage, sendBlockReason, whatsappUrl } from './returnReminder.js'
import { DEFAULT_OPT_OUT_NOTICE, withOptOutNotice } from './reminderTemplates.js'

const MAX_MESSAGE_LENGTH = 1000

// "Chamar para agendar": compose -> open WhatsApp -> "Você enviou?" -> record.
// The state is re-read on open; only an explicit "Sim" records the reminder,
// and retries reuse the same idempotency key.
export default function ReminderDialog({ customerId, customerName, onClose, onRecorded }) {
    const profile = useProfile()
    const [idempotencyKey] = useState(() => newIdempotencyKey())
    const [phase, setPhase] = useState('loading')
    const [info, setInfo] = useState(null)
    const [message, setMessage] = useState('')
    const [optOutNotice, setOptOutNotice] = useState(DEFAULT_OPT_OUT_NOTICE)
    const [error, setError] = useState('')

    useEffect(() => {
        let active = true
        Promise.all([getCustomerDetails(customerId), getReturnReminderSettings()])
            .then(([details, settings]) => {
                if (!active) return
                const returnInfo = details.returnInfo
                setInfo(returnInfo)
                if (sendBlockReason(returnInfo)) {
                    setPhase('blocked')
                    return
                }
                if (settings.optOutNotice) setOptOutNotice(settings.optOutNotice)
                setMessage(renderReminderMessage(settings.reminderTemplate ?? settings.defaultTemplate, {
                    name: details.customer?.name ?? customerName,
                    barbershop: profile?.name,
                    days: returnInfo.daysSinceVisit,
                    link: bookingLink(profile?.slug)
                }))
                setPhase('compose')
            })
            .catch((requestError) => {
                if (!active) return
                setError(getErrorMessage(requestError, 'Não foi possível preparar a mensagem.'))
                setPhase('load-error')
            })
        return () => { active = false }
    }, [customerId, customerName, profile?.name, profile?.slug])

    async function recordReminder() {
        setPhase('saving')
        setError('')
        try {
            await recordCustomerReminder(customerId, { message: fullMessage, idempotencyKey })
            onRecorded()
        } catch (requestError) {
            setError(getErrorMessage(requestError, 'Não foi possível registrar o aviso.'))
            setPhase('save-error')
        }
    }

    const trimmed = message.trim()
    // The owner edits only their text; the opt-out line is always appended.
    const fullMessage = withOptOutNotice(trimmed, optOutNotice)
    const maxEditableLength = MAX_MESSAGE_LENGTH - optOutNotice.length - 2
    const link = info?.whatsappNumber ? whatsappUrl(info.whatsappNumber, fullMessage) : '#'

    return (
        <Dialog title={`Chamar ${customerName} para agendar`} titleId="reminder-dialog-title" onClose={onClose} wide>
            {phase === 'loading' && <p role="status">Preparando a mensagem...</p>}

            {phase === 'load-error' && (
                <>
                    <p className="ui-alert" role="alert"><Icon name="alert" />{error}</p>
                    <div className="ui-dialog__actions">
                        <button type="button" className="ui-button ui-button--secondary" onClick={onClose}>Fechar</button>
                    </div>
                </>
            )}

            {phase === 'blocked' && (
                <>
                    <p className="ui-alert ui-alert--info" role="status"><Icon name="info" />{sendBlockReason(info)}</p>
                    <div className="ui-dialog__actions">
                        <button type="button" className="ui-button ui-button--secondary" onClick={onClose}>Entendi</button>
                    </div>
                </>
            )}

            {phase === 'compose' && (
                <>
                    {info?.phoneKind === 'landline' && (
                        <p className="ui-alert ui-alert--info"><Icon name="phone" />Este número pode ser fixo e não ter WhatsApp.</p>
                    )}
                    <div className="reminder-dialog__field">
                        <label htmlFor="reminder-message">Mensagem</label>
                        <textarea
                            id="reminder-message"
                            rows={6}
                            maxLength={maxEditableLength}
                            value={message}
                            onChange={(event) => setMessage(event.target.value)}
                            aria-describedby="reminder-message-count reminder-opt-out"
                        />
                        <small id="reminder-message-count">{message.length}/{maxEditableLength} caracteres · você pode editar antes de enviar</small>
                        <p id="reminder-opt-out" className="reminder-dialog__opt-out">
                            <span>Sempre vai no final, sem poder mudar:</span> {optOutNotice}
                        </p>
                    </div>
                    <div className="ui-dialog__actions">
                        <button type="button" className="ui-button ui-button--secondary" onClick={onClose}>Cancelar</button>
                        {trimmed ? (
                            <a
                                className="ui-button ui-button--primary"
                                href={link}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setPhase('confirm')}
                            >
                                <Icon name="whatsapp" />Abrir WhatsApp
                            </a>
                        ) : (
                            <button type="button" className="ui-button ui-button--primary" disabled>Abrir WhatsApp</button>
                        )}
                    </div>
                </>
            )}

            {(phase === 'confirm' || phase === 'saving' || phase === 'save-error') && (
                <>
                    <p className="reminder-dialog__question">Você enviou a mensagem?</p>
                    <p>O WhatsApp não avisa o NAVAL quando a mensagem sai. Só confirme se você enviou de verdade.</p>
                    {phase === 'save-error' && <p className="ui-alert" role="alert"><Icon name="alert" />{error}</p>}
                    <div className="ui-dialog__actions">
                        <a className="ui-button ui-button--ghost" href={link} target="_blank" rel="noopener noreferrer">
                            Abrir WhatsApp de novo
                        </a>
                        <button type="button" className="ui-button ui-button--secondary" onClick={onClose} disabled={phase === 'saving'}>
                            Não enviei
                        </button>
                        <button type="button" className="ui-button ui-button--primary" onClick={recordReminder} disabled={phase === 'saving'}>
                            {phase === 'saving' ? 'Registrando...' : phase === 'save-error' ? 'Tentar novamente' : 'Sim, enviei'}
                        </button>
                    </div>
                </>
            )}
        </Dialog>
    )
}
