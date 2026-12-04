import Icon from '../../../components/ui/Icon.jsx'
import { formatDayAndTime, formatShortDate, lastVisitSummary, sendBlockReason } from './returnReminder.js'

// Return status block between the customer header and the history.
export default function ReturnInfoBlock({ info, onCall, onResend, onToggleOptOut, optOutBusy }) {
    if (!info) return null

    const summary = lastVisitSummary(info)
    const blockReason = sendBlockReason(info)
    const invalidPhone = !info.whatsappNumber

    return (
        <section className={`customers__return customers__return--${info.returnStatus}`} aria-label="Retorno do cliente">
            <p className="customers__return-summary">
                <Icon name="clock" />
                {summary ?? 'Ainda sem atendimentos'}
            </p>

            {info.returnStatus === 'due' && (
                <div className="customers__return-action">
                    <button type="button" className="ui-button ui-button--primary" onClick={onCall} disabled={invalidPhone}>
                        <Icon name="whatsapp" />Chamar para agendar
                    </button>
                    {invalidPhone && <small role="note">{blockReason}</small>}
                </div>
            )}

            {info.returnStatus === 'notified' && (
                <div className="customers__return-action">
                    <p>Avisado em {formatShortDate(info.lastReminderAt)} por você.</p>
                    <button type="button" className="ui-button ui-button--secondary" onClick={onResend} disabled={invalidPhone}>
                        Reenviar aviso
                    </button>
                </div>
            )}

            {info.returnStatus === 'scheduled' && info.nextAppointmentAt && (
                <p>Próximo horário: {formatDayAndTime(info.nextAppointmentAt)}.</p>
            )}

            {info.returnStatus === 'on_time' && (
                <p>Em dia. O prazo de retorno é de {info.returnIntervalDays} dias.</p>
            )}

            {info.returnStatus === 'opted_out' && (
                <p>
                    Este cliente pediu para não receber avisos
                    {info.remindersOptOutAt ? ` (registrado por você em ${formatShortDate(info.remindersOptOutAt)})` : ''}.
                </p>
            )}

            <label className="customers__opt-out">
                <input
                    type="checkbox"
                    checked={info.remindersOptOut}
                    disabled={optOutBusy}
                    onChange={(event) => onToggleOptOut(event.target.checked)}
                />
                <span>Não enviar avisos a este cliente</span>
            </label>
        </section>
    )
}
