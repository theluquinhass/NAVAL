import { useEffect, useState } from 'react'
import Icon from '../../../components/ui/Icon.jsx'
import PageHeader from '../../../components/ui/PageHeader.jsx'
import EmptyState from '../../../components/ui/EmptyState.jsx'
import { useConfirm, useToast } from '../../../components/ui/feedbackContext.js'
import { deleteScheduleBlock, listScheduleBlocks } from '../../../services/scheduleBlocksApi.js'
import { fortalezaToday, getErrorMessage } from '../../../utils/dashboard.js'
import BlockDialog from '../Agenda/BlockDialog.jsx'
import { formatSelectedDate, formatTime } from '../Agenda/agendaDateTime.js'
import { blockListLabel, blockStartDay } from '../Agenda/scheduleBlocks.js'
import '../Agenda/agenda.css'
import './scheduleBlocks.css'

// The API accepts periods of up to 366 days. The form accepts blocks up to
// today + 365 days, so 366 days from now covers that whole last day.
const WINDOW_DAYS = 366
const DAY_MS = 24 * 60 * 60 * 1000

function upcomingPeriod(now = Date.now()) {
    return { from: new Date(now).toISOString(), to: new Date(now + WINDOW_DAYS * DAY_MS).toISOString() }
}

// A block that already started (vacation in progress) is listed under today.
function groupByDay(blocks, today) {
    const sorted = [...blocks].sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))
    return sorted.reduce((groups, block) => {
        const startDay = blockStartDay(block)
        const day = startDay < today ? today : startDay
        const last = groups.at(-1)
        if (last?.day === day) return [...groups.slice(0, -1), { day, blocks: [...last.blocks, block] }]
        return [...groups, { day, blocks: [block] }]
    }, [])
}

function dayHeading(day, today) {
    const date = formatSelectedDate(day)
    return day === today ? `Hoje, ${date}` : date
}

function removeLabel(block, day, range) {
    const when = range.startsWith('Dia inteiro') ? range.toLowerCase() : `das ${formatTime(block.starts_at)}`
    return `Remover bloqueio de ${formatSelectedDate(day)}, ${when}`
}

// Lunch breaks, days off and vacations in one place (the Agenda shows them day by day).
export default function ScheduleBlocks() {
    const notify = useToast()
    const confirm = useConfirm()
    const [blocks, setBlocks] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [refreshKey, setRefreshKey] = useState(0)
    const [dialogOpen, setDialogOpen] = useState(false)
    const [busyId, setBusyId] = useState('')
    const today = fortalezaToday()

    useEffect(() => {
        let active = true
        const { from, to } = upcomingPeriod()
        listScheduleBlocks(from, to)
            .then((items) => { if (active) setBlocks(items) })
            .catch((requestError) => {
                if (active) setError(getErrorMessage(requestError, 'Não foi possível carregar os bloqueios.'))
            })
            .finally(() => { if (active) setLoading(false) })
        return () => { active = false }
    }, [refreshKey])

    function reload() {
        setLoading(true)
        setError('')
        setRefreshKey((current) => current + 1)
    }

    function handleCreated() {
        setDialogOpen(false)
        reload()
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

    const openDialog = () => setDialogOpen(true)
    const groups = groupByDay(blocks, today)

    return (
        <main className="dashboard-agenda schedule-blocks-page">
            <PageHeader
                eyebrow="Barbearia"
                title="Bloqueios de horário"
                description="Feche horários para almoço, folga, férias ou compromissos. Ninguém consegue agendar nesses horários pela sua página."
                actions={(
                    <button className="ui-button ui-button--primary" type="button" onClick={openDialog}>
                        <Icon name="plus" />Bloquear horário
                    </button>
                )}
            />

            <section className="dashboard-agenda__panel" aria-labelledby="schedule-blocks-title">
                <div className="dashboard-agenda__title-row">
                    <h2 id="schedule-blocks-title">Próximos bloqueios</h2>
                    {!loading && !error && blocks.length > 0 && (
                        <span className="ui-badge ui-badge--brand">{blocks.length} {blocks.length === 1 ? 'bloqueio' : 'bloqueios'}</span>
                    )}
                </div>

                <div className="dashboard-agenda__content" aria-live="polite">
                    {loading ? (
                        <p className="dashboard-agenda__feedback">Carregando bloqueios...</p>
                    ) : error ? (
                        <div className="dashboard-agenda__feedback dashboard-agenda__feedback--error" role="alert">
                            <p>{error}</p>
                            <button type="button" className="ui-button ui-button--secondary" onClick={reload}>Tentar novamente</button>
                        </div>
                    ) : groups.length === 0 ? (
                        <EmptyState
                            icon="clock"
                            title="Nenhum horário bloqueado"
                            action={<button type="button" className="ui-button ui-button--secondary" onClick={openDialog}><Icon name="plus" />Bloquear horário</button>}
                        >
                            Todos os seus horários de atendimento estão abertos para agendamento.
                        </EmptyState>
                    ) : (
                        <div className="schedule-blocks__days">
                            {groups.map((group) => (
                                <section className="schedule-blocks__day" key={group.day} aria-label={dayHeading(group.day, today)}>
                                    <h3 className="schedule-blocks__day-title">{dayHeading(group.day, today)}</h3>
                                    <ul className="agenda-blocks">
                                        {group.blocks.map((block) => {
                                            const range = blockListLabel(block)
                                            return (
                                                <li className="agenda-blocks__item" key={block.id}>
                                                    <Icon name="clock" />
                                                    <div className="agenda-blocks__text">
                                                        <strong>{range}</strong>
                                                        {block.reason && <span className="agenda-blocks__reason">{block.reason}</span>}
                                                    </div>
                                                    <button
                                                        type="button"
                                                        className="ui-button ui-button--ghost dashboard-agenda__action"
                                                        disabled={busyId === block.id}
                                                        aria-label={removeLabel(block, group.day, range)}
                                                        onClick={() => removeBlock(block)}
                                                    >
                                                        Remover
                                                    </button>
                                                </li>
                                            )
                                        })}
                                    </ul>
                                </section>
                            ))}
                        </div>
                    )}
                </div>
            </section>

            {dialogOpen && (
                <BlockDialog initialDate={today} today={today} onClose={() => setDialogOpen(false)} onCreated={handleCreated} />
            )}
        </main>
    )
}
