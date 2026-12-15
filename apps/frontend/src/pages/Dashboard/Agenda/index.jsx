import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import DatePicker from '../../../components/DatePicker.jsx'
import Icon from '../../../components/ui/Icon.jsx'
import PageHeader from '../../../components/ui/PageHeader.jsx'
import EmptyState from '../../../components/ui/EmptyState.jsx'
import { useConfirm, useToast } from '../../../components/ui/feedbackContext.js'
import { useProfile } from '../../../hooks/useProfile.js'
import { NEW_BOOKING_EVENT } from '../../../hooks/useBookingNotifications.js'
import { getAppointments, updateAppointmentStatus } from '../../../services/schedulingApi.js'
import { deleteScheduleBlock, listScheduleBlocks } from '../../../services/scheduleBlocksApi.js'
import { appointmentConfirmationMessage, appointmentEvent, brWhatsappNumber, googleCalendarUrl } from '../../../utils/calendarEvent.js'
import { fortalezaToday, getErrorMessage } from '../../../utils/dashboard.js'
import { whatsappUrl } from '../Customers/returnReminder.js'
import AppointmentDialog from './AppointmentDialog.jsx'
import BlockDialog from './BlockDialog.jsx'
import ScheduleBlockList from './ScheduleBlockList.jsx'
import { blocksOnDay, weekBlockLabel } from './scheduleBlocks.js'
import { AGENDA_ERROR_MESSAGES } from './agendaMessages.js'
import {
    formatSelectedDate,
    formatTime,
    formatWeekday,
    formatWeekRange,
    getDayRange,
    getWeekDays,
    getWeekRange,
    shiftDate
} from './agendaDateTime.js'
import './agenda.css'

const VIEWS = [
    { id: 'day', label: 'Dia', step: 1 },
    { id: 'week', label: 'Semana', step: 7 }
]

function getStatus(status) {
    if (status === 'confirmed') return { label: 'Confirmado', className: 'agenda-status--confirmed', badge: 'success' }
    if (status === 'cancelled') return { label: 'Cancelado', className: 'agenda-status--cancelled', badge: 'danger' }
    if (status === 'no_show') return { label: 'Faltou', className: 'agenda-status--no-show', badge: 'warning' }
    return { label: status, className: 'agenda-status--other', badge: 'neutral' }
}

// `now` is the moment the list was loaded, so rendering stays pure.
function hasStarted(appointment, now) {
    return new Date(appointment.starts_at).getTime() <= now
}

function confirmationWhatsappUrl(appointment, barbershop) {
    const number = brWhatsappNumber(appointment.customer_phone)
    if (!number) return null
    const service = appointment.service?.name || 'Atendimento'
    const event = appointmentEvent({
        id: appointment.id,
        barbershop,
        service,
        startsAt: appointment.starts_at,
        endsAt: appointment.ends_at
    })
    return whatsappUrl(number, appointmentConfirmationMessage({
        customerName: appointment.customer_name,
        barbershop,
        service,
        startsAt: appointment.starts_at,
        calendarUrl: googleCalendarUrl(event)
    }))
}

// Upcoming confirmed appointment: the owner can send the customer a WhatsApp
// confirmation carrying a "save to calendar" link (a reminder on their phone).
function SendConfirmationLink({ appointment, barbershop }) {
    const href = confirmationWhatsappUrl(appointment, barbershop)
    if (!href) return null
    return (
        <a
            className="ui-button ui-button--ghost dashboard-agenda__action"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Enviar confirmação para ${appointment.customer_name} pelo WhatsApp`}
        >
            <Icon name="whatsapp" />Enviar confirmação
        </a>
    )
}

const STATUS_SUCCESS_MESSAGES = {
    'confirmed:cancelled': 'Agendamento cancelado.',
    'cancelled:confirmed': 'Cancelamento desfeito.',
    'confirmed:no_show': 'Falta registrada.',
    'no_show:confirmed': 'Falta desfeita.'
}

function AppointmentActions({ appointment, now, busy, barbershop, onChangeStatus, onReschedule }) {
    if (appointment.status === 'confirmed' && !hasStarted(appointment, now)) {
        return (
            <div className="dashboard-agenda__actions">
                <SendConfirmationLink appointment={appointment} barbershop={barbershop} />
                <button
                    type="button"
                    className="ui-button ui-button--ghost dashboard-agenda__action dashboard-agenda__action--danger"
                    disabled={busy}
                    aria-label={`Cancelar agendamento de ${appointment.customer_name}`}
                    onClick={() => onChangeStatus(appointment, 'cancelled')}
                >
                    Cancelar
                </button>
            </div>
        )
    }
    if (appointment.status === 'cancelled' && !hasStarted(appointment, now)) {
        return (
            <div className="dashboard-agenda__actions">
                <button type="button" className="ui-button ui-button--ghost dashboard-agenda__action" disabled={busy} onClick={() => onChangeStatus(appointment, 'confirmed')}>
                    Desfazer cancelamento
                </button>
                <button
                    type="button"
                    className="ui-button ui-button--ghost dashboard-agenda__action"
                    disabled={busy}
                    aria-label={`Remarcar ${appointment.customer_name}`}
                    onClick={() => onReschedule(appointment)}
                >
                    <Icon name="calendar" />Remarcar
                </button>
            </div>
        )
    }
    if (appointment.status === 'confirmed' && hasStarted(appointment, now)) {
        return (
            <button type="button" className="ui-button ui-button--ghost dashboard-agenda__action" disabled={busy} onClick={() => onChangeStatus(appointment, 'no_show')}>
                Marcar falta
            </button>
        )
    }
    if (appointment.status === 'no_show') {
        return (
            <button type="button" className="ui-button ui-button--ghost dashboard-agenda__action" disabled={busy} onClick={() => onChangeStatus(appointment, 'confirmed')}>
                Desfazer falta
            </button>
        )
    }
    return null
}

function DayList({ appointments, loadedAt, busyId, barbershop, onChangeStatus, onReschedule }) {
    return (
        <ol className="dashboard-agenda__list">
            {appointments.map((appointment) => {
                const status = getStatus(appointment.status)
                return (
                    <li className={`dashboard-agenda__appointment ${status.className}`} key={appointment.id}>
                        <time className="dashboard-agenda__time" dateTime={appointment.starts_at}>{formatTime(appointment.starts_at)}</time>
                        <article className="dashboard-agenda__appointment-body">
                            <div className="dashboard-agenda__appointment-main">
                                <div>
                                    <h3>{appointment.customer_name}</h3>
                                    <p>{appointment.service?.name || 'Serviço indisponível'}</p>
                                </div>
                                <span className={`ui-badge ui-badge--${status.badge}`}>{status.label}</span>
                            </div>
                            <div className="dashboard-agenda__appointment-footer">
                                <p className="dashboard-agenda__duration"><Icon name="clock" />{formatTime(appointment.starts_at)} – {formatTime(appointment.ends_at)}</p>
                                <AppointmentActions appointment={appointment} now={loadedAt} busy={busyId === appointment.id} barbershop={barbershop} onChangeStatus={onChangeStatus} onReschedule={onReschedule} />
                            </div>
                        </article>
                    </li>
                )
            })}
        </ol>
    )
}

function WeekGrid({ selectedDate, today, appointments, blocks, onOpenDay }) {
    const days = getWeekDays(selectedDate)
    const byDay = new Map(days.map((day) => [day, []]))
    for (const appointment of appointments) {
        byDay.get(fortalezaToday(new Date(appointment.starts_at)))?.push(appointment)
    }

    return (
        <ol className="agenda-week">
            {days.map((day) => {
                const items = byDay.get(day)
                const dayBlocks = blocksOnDay(blocks, day)
                const confirmed = items.filter((item) => item.status === 'confirmed').length
                return (
                    <li key={day} className={`agenda-week__day${day === today ? ' agenda-week__day--today' : ''}`}>
                        <button type="button" className="agenda-week__header" onClick={() => onOpenDay(day)} aria-label={`Ver ${formatSelectedDate(day)}: ${confirmed} confirmados`}>
                            <span>{formatWeekday(day)}</span>
                            <strong>{confirmed}</strong>
                        </button>
                        {items.length === 0 && dayBlocks.length === 0 ? (
                            <p className="agenda-week__free">Livre</p>
                        ) : (
                            <ul className="agenda-week__items">
                                {dayBlocks.map((block) => (
                                    <li key={`block-${block.id}`} className="agenda-week__item agenda-week__item--blocked">
                                        <span>{weekBlockLabel(block, day)}</span>
                                    </li>
                                ))}
                                {items.map((appointment) => {
                                    const status = getStatus(appointment.status)
                                    return (
                                        <li key={appointment.id} className={`agenda-week__item ${status.className}`}>
                                            <time dateTime={appointment.starts_at}>{formatTime(appointment.starts_at)}</time>
                                            <span>{appointment.customer_name}</span>
                                            {appointment.status === 'cancelled' && <small>Cancelado</small>}
                                            {appointment.status === 'no_show' && <small>Faltou</small>}
                                        </li>
                                    )
                                })}
                            </ul>
                        )}
                    </li>
                )
            })}
        </ol>
    )
}

export default function Agenda() {
    const profile = useProfile()
    const notify = useToast()
    const confirm = useConfirm()
    const [busyId, setBusyId] = useState('')
    const [searchParams, setSearchParams] = useSearchParams()
    const [view, setView] = useState('day')
    const [selectedDate, setSelectedDate] = useState(fortalezaToday)
    const [appointments, setAppointments] = useState([])
    const [blocks, setBlocks] = useState([])
    const [blocksFailed, setBlocksFailed] = useState(false)
    const [blockDialogOpen, setBlockDialogOpen] = useState(false)
    const [loadedAt, setLoadedAt] = useState(0)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [refreshKey, setRefreshKey] = useState(0)
    // `?novo=1` (from the dashboard shortcut) opens the dialog right away.
    const [modalOpen, setModalOpen] = useState(() => searchParams.get('novo') === '1')
    const [dialogSession, setDialogSession] = useState(0)
    // Prefilled customer for "Remarcar" (null = blank form).
    const [rescheduleFrom, setRescheduleFrom] = useState(null)
    const today = fortalezaToday()
    const currentView = VIEWS.find((item) => item.id === view)

    useEffect(() => {
        if (searchParams.get('novo') !== '1') return
        const next = new URLSearchParams(searchParams)
        next.delete('novo')
        setSearchParams(next, { replace: true })
    }, [searchParams, setSearchParams])

    useEffect(() => {
        let active = true
        const { from, to } = view === 'week' ? getWeekRange(selectedDate) : getDayRange(selectedDate)
        // A failure in the blocks must not hide the customers of the day.
        const blocksRequest = listScheduleBlocks(from, to).catch(() => null)
        Promise.all([getAppointments(from, to), blocksRequest])
            .then(([items, dayBlocks]) => {
                if (!active) return
                setAppointments(items)
                setBlocks(dayBlocks ?? [])
                setBlocksFailed(dayBlocks === null)
                setLoadedAt(Date.now())
            })
            .catch((requestError) => {
                if (active) setError(getErrorMessage(requestError, 'Não foi possível carregar a agenda.', AGENDA_ERROR_MESSAGES))
            })
            .finally(() => { if (active) setLoading(false) })
        return () => { active = false }
    }, [selectedDate, view, refreshKey])

    // A booking arrived through the public link (dashboard polling): reload.
    useEffect(() => {
        function onNewBooking() { setRefreshKey((current) => current + 1) }
        window.addEventListener(NEW_BOOKING_EVENT, onNewBooking)
        return () => window.removeEventListener(NEW_BOOKING_EVENT, onNewBooking)
    }, [])

    const closeModal = useCallback(() => setModalOpen(false), [])

    const handleCreated = useCallback((date) => {
        setModalOpen(false)
        setSelectedDate(date)
        setLoading(true)
        setError('')
        setRefreshKey((current) => current + 1)
        notify('Agendamento criado com sucesso.')
    }, [notify])

    function handleBlockCreated(_block, date) {
        setBlockDialogOpen(false)
        setSelectedDate(date)
        setLoading(true)
        setError('')
        setRefreshKey((current) => current + 1)
        notify('Horário bloqueado.')
    }

    async function removeBlock(block) {
        const accepted = await confirm({
            title: 'Remover este bloqueio?',
            message: 'O horário volta a ficar disponível para os clientes agendarem.',
            confirmLabel: 'Remover bloqueio',
            cancelLabel: 'Voltar'
        })
        if (!accepted) return
        setBusyId(block.id)
        try {
            await deleteScheduleBlock(block.id)
            setBlocks((current) => current.filter((item) => item.id !== block.id))
            notify('Bloqueio removido.')
        } catch (requestError) {
            notify(getErrorMessage(requestError, 'Não foi possível remover o bloqueio.'), { tone: 'error' })
        } finally {
            setBusyId('')
        }
    }

    function confirmStatusChange(appointment, status) {
        if (status === 'no_show') {
            return confirm({
                title: `Marcar falta de ${appointment.customer_name}?`,
                message: 'Este horário deixa de contar como atendimento no histórico e no aviso de retorno. Você pode desfazer depois.',
                confirmLabel: 'Marcar falta'
            })
        }
        if (status === 'cancelled') {
            return confirm({
                title: `Cancelar o agendamento de ${appointment.customer_name}?`,
                message: 'O horário fica livre para outro agendamento. Para remarcar, use "Remarcar" depois de cancelar.',
                confirmLabel: 'Cancelar agendamento',
                cancelLabel: 'Voltar',
                tone: 'danger'
            })
        }
        return Promise.resolve(true)
    }

    async function changeStatus(appointment, status) {
        if (!await confirmStatusChange(appointment, status)) return
        setBusyId(appointment.id)
        try {
            const updated = await updateAppointmentStatus(appointment.id, status)
            setAppointments((current) => current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)))
            notify(STATUS_SUCCESS_MESSAGES[`${appointment.status}:${status}`] || 'Agendamento atualizado.')
        } catch (requestError) {
            // The API explains each refusal (slot taken, payment, already started) in pt-BR.
            notify(getErrorMessage(requestError, 'Não foi possível atualizar o agendamento.'), { tone: 'error' })
        } finally {
            setBusyId('')
        }
    }

    function openModal(prefill = null) {
        setRescheduleFrom(prefill)
        setDialogSession((current) => current + 1)
        setModalOpen(true)
    }

    function reschedule(appointment) {
        openModal({
            customerName: appointment.customer_name || '',
            customerPhone: appointment.customer_phone || '',
            serviceId: appointment.service?.id || ''
        })
    }

    function reload(change) {
        setLoading(true)
        setError('')
        change()
    }

    function changeAgendaDate(date) {
        if (!date || date === selectedDate) return
        reload(() => setSelectedDate(date))
    }

    function changeView(nextView) {
        if (nextView === view) return
        reload(() => setView(nextView))
    }

    function openDay(date) {
        reload(() => {
            setView('day')
            setSelectedDate(date)
        })
    }

    const confirmedCount = appointments.filter((appointment) => appointment.status === 'confirmed').length
    const dayBlocks = blocksOnDay(blocks, selectedDate)
    const title = view === 'week' ? formatWeekRange(selectedDate) : formatSelectedDate(selectedDate)

    return (
        <main className="dashboard-agenda">
            <PageHeader
                eyebrow="Atendimento"
                title="Agenda"
                description="Veja quem vem hoje, navegue pelos dias e marque horários para seus clientes."
                actions={(
                    <>
                        <button className="ui-button ui-button--secondary" type="button" onClick={() => setBlockDialogOpen(true)}>
                            <Icon name="clock" />Bloquear horário
                        </button>
                        <button className="ui-button ui-button--primary" type="button" onClick={() => openModal()}>
                            <Icon name="plus" />Novo agendamento
                        </button>
                    </>
                )}
            />

            <section className="dashboard-agenda__panel" aria-label={view === 'week' ? 'Agenda semanal' : 'Agenda diária'}>
                <div className="dashboard-agenda__toolbar">
                    <div className="agenda-views" role="group" aria-label="Visualização">
                        {VIEWS.map((item) => (
                            <button key={item.id} type="button" aria-pressed={view === item.id} className={`agenda-views__option${view === item.id ? ' agenda-views__option--active' : ''}`} onClick={() => changeView(item.id)}>
                                {item.label}
                            </button>
                        ))}
                    </div>
                    <div className="dashboard-agenda__date-nav">
                        <button type="button" className="ui-icon-button" aria-label={view === 'week' ? 'Semana anterior' : 'Dia anterior'} onClick={() => changeAgendaDate(shiftDate(selectedDate, -currentView.step))}><Icon name="chevronLeft" /></button>
                        <button type="button" className="ui-button ui-button--secondary" onClick={() => changeAgendaDate(today)}>Hoje</button>
                        <button type="button" className="ui-icon-button" aria-label={view === 'week' ? 'Próxima semana' : 'Próximo dia'} onClick={() => changeAgendaDate(shiftDate(selectedDate, currentView.step))}><Icon name="chevronRight" /></button>
                    </div>
                    <div className="dashboard-agenda__date-picker">
                        <DatePicker compact ariaLabel="Selecionar data da agenda" value={selectedDate} onChange={changeAgendaDate} />
                    </div>
                </div>

                <div className="dashboard-agenda__title-row">
                    <h2>{title}</h2>
                    {!loading && !error && <span className="ui-badge ui-badge--brand">{confirmedCount} {confirmedCount === 1 ? 'confirmado' : 'confirmados'}</span>}
                </div>

                <div className="dashboard-agenda__content" aria-live="polite">
                    {!loading && !error && blocksFailed && (
                        <p className="dashboard-agenda__notice" role="status">Não foi possível carregar os bloqueios de horário. Os atendimentos abaixo estão atualizados.</p>
                    )}
                    {loading ? (
                        <p className="dashboard-agenda__feedback">Carregando atendimentos...</p>
                    ) : error ? (
                        <div className="dashboard-agenda__feedback dashboard-agenda__feedback--error" role="alert">
                            <p>{error}</p>
                            <button type="button" className="ui-button ui-button--secondary" onClick={() => reload(() => setRefreshKey((current) => current + 1))}>Tentar novamente</button>
                        </div>
                    ) : view === 'week' ? (
                        <WeekGrid selectedDate={selectedDate} today={today} appointments={appointments} blocks={blocks} onOpenDay={openDay} />
                    ) : appointments.length === 0 && dayBlocks.length === 0 ? (
                        <EmptyState
                            icon="calendar"
                            title="Dia livre por aqui"
                            action={<button type="button" className="ui-button ui-button--secondary" onClick={() => openModal()}><Icon name="plus" />Marcar um horário</button>}
                        >
                            Não há atendimentos marcados para esta data.
                        </EmptyState>
                    ) : (
                        <>
                            <ScheduleBlockList blocks={dayBlocks} day={selectedDate} busyId={busyId} onRemove={removeBlock} />
                            {appointments.length > 0 && (
                                <DayList appointments={appointments} loadedAt={loadedAt} busyId={busyId} barbershop={profile?.name || 'barbearia'} onChangeStatus={changeStatus} onReschedule={reschedule} />
                            )}
                        </>
                    )}
                </div>
            </section>

            <AppointmentDialog
                key={dialogSession}
                open={modalOpen}
                initialDate={selectedDate < today ? today : selectedDate}
                today={today}
                initialValues={rescheduleFrom}
                profileSlug={profile?.slug}
                onClose={closeModal}
                onCreated={handleCreated}
            />

            {blockDialogOpen && (
                <BlockDialog
                    initialDate={selectedDate < today ? today : selectedDate}
                    today={today}
                    onClose={() => setBlockDialogOpen(false)}
                    onCreated={handleBlockCreated}
                />
            )}
        </main>
    )
}
