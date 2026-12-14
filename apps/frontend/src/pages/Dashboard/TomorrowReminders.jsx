import { useEffect, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import { getAppointments } from '../../services/schedulingApi.js'
import { appointmentReminderMessage, brWhatsappNumber } from '../../utils/calendarEvent.js'
import { addDays, fortalezaToday, getErrorMessage, periodBounds, TIME_ZONE } from '../../utils/dashboard.js'
import { whatsappUrl } from '../../utils/whatsapp.js'
import { markReminded, wasReminded } from './reminderSentState.js'

function formatTime(value) {
    return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE }).format(new Date(value))
}

function reminderUrl(appointment, barbershop) {
    const number = brWhatsappNumber(appointment.customer_phone)
    if (!number) return null
    return whatsappUrl(number, appointmentReminderMessage({
        customerName: appointment.customer_name,
        barbershop,
        service: appointment.service?.name || 'Atendimento',
        startsAt: appointment.starts_at
    }))
}

function ReminderItem({ appointment, barbershop, reminded, onRemind }) {
    const href = reminderUrl(appointment, barbershop)
    return (
        <li className="dashboard-appointment">
            <time className="dashboard-appointment__time" dateTime={appointment.starts_at}>{formatTime(appointment.starts_at)}</time>
            <div className="dashboard-appointment__person">
                <strong>{appointment.customer_name}</strong>
                <span>{href ? (appointment.service?.name || 'Serviço não informado') : 'Telefone sem WhatsApp válido'}</span>
            </div>
            {href && (
                <div className="dashboard-reminder__actions">
                    {reminded && <span className="ui-badge ui-badge--success">Lembrado</span>}
                    <a
                        className={`ui-button ${reminded ? 'ui-button--ghost' : 'ui-button--secondary'}`}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Lembrar ${appointment.customer_name} pelo WhatsApp${reminded ? ' de novo' : ''}`}
                        onClick={() => onRemind(appointment.id)}
                    >
                        <Icon name="whatsapp" />{reminded ? 'De novo' : 'Lembrar'}
                    </a>
                </div>
            )}
        </li>
    )
}

// Tomorrow's confirmed customers, each one WhatsApp tap away from a reminder.
// Sent from the owner's own WhatsApp: no quota and no API cost.
export default function TomorrowReminders({ barbershop }) {
    const tomorrow = addDays(fortalezaToday(), 1)
    const { from, to } = periodBounds(tomorrow, tomorrow)
    const [appointments, setAppointments] = useState(null)
    const [error, setError] = useState('')
    const [attempt, setAttempt] = useState(0)
    const [remindedIds, setRemindedIds] = useState(() => new Set())

    useEffect(() => {
        let active = true
        getAppointments(from, to)
            .then((items) => {
                if (!active) return
                const confirmed = (items ?? [])
                    .filter((item) => item.status === 'confirmed')
                    .sort((left, right) => new Date(left.starts_at) - new Date(right.starts_at))
                setAppointments(confirmed)
                setRemindedIds(new Set(confirmed.filter((item) => wasReminded(item.id)).map((item) => item.id)))
                setError('')
            })
            .catch((loadError) => {
                if (!active) return
                setError(getErrorMessage(loadError, 'Não foi possível carregar os clientes de amanhã.'))
            })
        return () => { active = false }
    }, [from, to, attempt])

    function remind(appointmentId) {
        markReminded(appointmentId)
        setRemindedIds((current) => new Set([...current, appointmentId]))
    }

    const remindedCount = appointments?.filter((item) => remindedIds.has(item.id)).length ?? 0

    return (
        <section className="dashboard-panel" aria-labelledby="reminders-title">
            <div className="dashboard-panel__heading">
                <h2 id="reminders-title">Lembretes de amanhã</h2>
                {appointments?.length > 0 && <span className="dashboard-reminder__progress">{remindedCount} de {appointments.length} lembrado(s)</span>}
            </div>
            {error ? (
                <div className="dashboard-error">
                    <p role="alert">{error}</p>
                    <button className="ui-button ui-button--secondary" type="button" onClick={() => { setError(''); setAttempt((current) => current + 1) }}>Tentar novamente</button>
                </div>
            ) : appointments === null ? (
                <p className="dashboard-loading" role="status">Carregando os clientes de amanhã...</p>
            ) : appointments.length === 0 ? (
                <p className="dashboard-reminder__empty">Ninguém marcado para amanhã.</p>
            ) : (
                <>
                    <p className="dashboard-reminder__hint">Um toque abre o seu WhatsApp com a mensagem pronta. Cliente lembrado falta menos.</p>
                    <ol className="dashboard-appointment-list">
                        {appointments.map((appointment) => (
                            <ReminderItem
                                key={appointment.id}
                                appointment={appointment}
                                barbershop={barbershop}
                                reminded={remindedIds.has(appointment.id)}
                                onRemind={remind}
                            />
                        ))}
                    </ol>
                </>
            )}
        </section>
    )
}
