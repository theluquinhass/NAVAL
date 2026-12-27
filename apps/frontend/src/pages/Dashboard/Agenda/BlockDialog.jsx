import { useRef, useState } from 'react'
import DatePicker from '../../../components/DatePicker.jsx'
import Dialog from '../../../components/ui/Dialog.jsx'
import { createScheduleBlock } from '../../../services/scheduleBlocksApi.js'
import { addDays, getErrorMessage, toFortalezaIso } from '../../../utils/dashboard.js'

const MAX_REASON_LENGTH = 80
// The Bloqueios page lists the next 366 days: a block further away would be invisible.
export const MAX_BLOCK_DAYS_AHEAD = 365
// Same limit as the API and the schedule_blocks CHECK (migration 202612140001).
export const MAX_RANGE_DAYS = 31
// "Até 00:00" closes the rest of the day: it ends at midnight of the next day.
const MIDNIGHT = '00:00'

const MODES = [
    { id: 'time', label: 'Um horário' },
    { id: 'day', label: 'Dia inteiro' },
    { id: 'range', label: 'Vários dias' }
]

function endsAtMidnight(form) {
    return form.to === MIDNIGHT && form.from !== MIDNIGHT
}

/** Days from `first` to `last`, both included (YYYY-MM-DD). */
function daysBetween(first, last) {
    return Math.round((Date.parse(`${last}T12:00:00Z`) - Date.parse(`${first}T12:00:00Z`)) / 86_400_000) + 1
}

function validateDay(date, today, label) {
    if (!date) return `Escolha o ${label}.`
    if (date < today) return `O ${label} não pode ser anterior a hoje.`
    if (date > addDays(today, MAX_BLOCK_DAYS_AHEAD)) return 'Escolha um dia dentro dos próximos 12 meses.'
    return ''
}

function validate(form, today) {
    if (form.mode === 'range') {
        const error = validateDay(form.date, today, 'primeiro dia') || validateDay(form.lastDate, today, 'último dia')
        if (error) return error
        if (form.lastDate < form.date) return 'O último dia deve ser igual ou depois do primeiro.'
        if (daysBetween(form.date, form.lastDate) > MAX_RANGE_DAYS) {
            return `Um bloqueio pode ter no máximo ${MAX_RANGE_DAYS} dias. Para um período maior, crie outro bloqueio em seguida.`
        }
        return ''
    }
    const error = validateDay(form.date, today, 'dia')
    if (error || form.mode === 'day') return error
    if (!form.from || !form.to) return 'Informe o horário de início e de fim.'
    if (form.to <= form.from && !endsAtMidnight(form)) return 'O fim deve ser depois do início.'
    return ''
}

function toPayload(form) {
    const reason = form.reason.trim() || null
    if (form.mode === 'range') {
        return { startsAt: toFortalezaIso(`${form.date}T00:00`), endsAt: toFortalezaIso(`${addDays(form.lastDate, 1)}T00:00`), reason }
    }
    if (form.mode === 'day') {
        return { startsAt: toFortalezaIso(`${form.date}T00:00`), endsAt: toFortalezaIso(`${addDays(form.date, 1)}T00:00`), reason }
    }
    const endDate = endsAtMidnight(form) ? addDays(form.date, 1) : form.date
    return { startsAt: toFortalezaIso(`${form.date}T${form.from}`), endsAt: toFortalezaIso(`${endDate}T${form.to}`), reason }
}

// Closes part of the agenda (lunch, day off, vacation) without touching working hours.
// The public page stops offering those times; existing customers block it (409).
export default function BlockDialog({ initialDate, today, onClose, onCreated }) {
    const [form, setForm] = useState({ mode: 'time', date: initialDate, lastDate: initialDate, from: '', to: '', reason: '' })
    const [message, setMessage] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const fromRef = useRef(null)
    const maxDate = addDays(today, MAX_BLOCK_DAYS_AHEAD)
    const isRange = form.mode === 'range'

    function update(field, value) {
        setForm((current) => {
            const next = { ...current, [field]: value }
            // Moving the first day past the last one drags the last day along.
            if (field === 'date' && next.lastDate < value) next.lastDate = value
            return next
        })
        setMessage('')
    }

    async function handleSubmit(event) {
        event.preventDefault()
        const error = validate(form, today)
        if (error) {
            setMessage(error)
            return
        }
        setSubmitting(true)
        try {
            const block = await createScheduleBlock(toPayload(form))
            onCreated(block, form.date)
        } catch (requestError) {
            setMessage(getErrorMessage(requestError, 'Não foi possível bloquear o horário.'))
            setSubmitting(false)
        }
    }

    return (
        <Dialog title="Bloquear horário" titleId="agenda-block-title" description="Feche um intervalo para almoço, folga, férias ou compromisso. Ninguém consegue marcar nesse período." onClose={onClose} initialFocusRef={fromRef}>
            <form className="dashboard-agenda__form" onSubmit={handleSubmit} noValidate>
                <fieldset className="agenda-block__modes">
                    <legend>O que fechar</legend>
                    <div className="agenda-block__mode-group">
                        {MODES.map((mode) => (
                            <label key={mode.id} className={`agenda-block__mode${form.mode === mode.id ? ' agenda-block__mode--active' : ''}`}>
                                <input type="radio" name="block-mode" value={mode.id} checked={form.mode === mode.id} onChange={() => update('mode', mode.id)} />
                                {mode.label}
                            </label>
                        ))}
                    </div>
                </fieldset>

                {isRange ? (
                    <>
                        <div className="agenda-block__times">
                            <div className="dashboard-agenda__field">
                                <label htmlFor="block-date">Primeiro dia</label>
                                <DatePicker id="block-date" ariaLabel="Primeiro dia do bloqueio" min={today} max={maxDate} value={form.date} onChange={(value) => update('date', value)} required />
                            </div>
                            <div className="dashboard-agenda__field">
                                <label htmlFor="block-last-date">Último dia</label>
                                <DatePicker id="block-last-date" ariaLabel="Último dia do bloqueio" min={form.date || today} max={maxDate} value={form.lastDate} onChange={(value) => update('lastDate', value)} required />
                            </div>
                        </div>
                        <p className="dashboard-agenda__field-help">Fecha os dias inteiros, do primeiro ao último, até {MAX_RANGE_DAYS} dias.</p>
                    </>
                ) : (
                    <div className="dashboard-agenda__field">
                        <label htmlFor="block-date">Dia</label>
                        <DatePicker id="block-date" ariaLabel="Dia do bloqueio" min={today} max={maxDate} value={form.date} onChange={(value) => update('date', value)} required />
                    </div>
                )}

                {form.mode === 'time' && (
                    <div className="agenda-block__times">
                        <label className="dashboard-agenda__field" htmlFor="block-from">
                            De
                            <input ref={fromRef} id="block-from" type="time" step="300" value={form.from} onChange={(event) => update('from', event.target.value)} required />
                        </label>
                        <label className="dashboard-agenda__field" htmlFor="block-to">
                            Até
                            <input id="block-to" type="time" step="300" value={form.to} onChange={(event) => update('to', event.target.value)} required />
                        </label>
                    </div>
                )}

                <label className="dashboard-agenda__field" htmlFor="block-reason">
                    Motivo (opcional)
                    <input id="block-reason" value={form.reason} maxLength={MAX_REASON_LENGTH} placeholder={isRange ? 'Férias, viagem...' : 'Almoço, folga, médico...'} aria-describedby="block-reason-help" onChange={(event) => update('reason', event.target.value)} />
                </label>
                <p className="dashboard-agenda__field-help" id="block-reason-help">Só você vê. O cliente só vê que o horário não está disponível.</p>

                {message && <p className="dashboard-agenda__form-message" role="alert">{message}</p>}
                <div className="ui-dialog__actions">
                    <button className="ui-button ui-button--secondary" type="button" onClick={onClose} disabled={submitting}>Voltar</button>
                    <button className="ui-button ui-button--primary" type="submit" disabled={submitting}>{submitting ? 'Salvando...' : 'Bloquear'}</button>
                </div>
            </form>
        </Dialog>
    )
}
