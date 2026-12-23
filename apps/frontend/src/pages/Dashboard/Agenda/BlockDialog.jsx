import { useRef, useState } from 'react'
import DatePicker from '../../../components/DatePicker.jsx'
import Dialog from '../../../components/ui/Dialog.jsx'
import { createScheduleBlock } from '../../../services/scheduleBlocksApi.js'
import { addDays, getErrorMessage, toFortalezaIso } from '../../../utils/dashboard.js'

const MAX_REASON_LENGTH = 80
// The Bloqueios page lists the next 365 days: a block further away would be invisible.
export const MAX_BLOCK_DAYS_AHEAD = 365
// "Até 00:00" closes the rest of the day: it ends at midnight of the next day.
const MIDNIGHT = '00:00'

function endsAtMidnight(form) {
    return form.to === MIDNIGHT && form.from !== MIDNIGHT
}

function validate(form, today) {
    if (!form.date) return 'Escolha o dia.'
    if (form.date < today) return 'O dia não pode ser anterior a hoje.'
    if (form.date > addDays(today, MAX_BLOCK_DAYS_AHEAD)) return 'Escolha um dia dentro dos próximos 12 meses.'
    if (form.wholeDay) return ''
    if (!form.from || !form.to) return 'Informe o horário de início e de fim.'
    if (form.to <= form.from && !endsAtMidnight(form)) return 'O fim deve ser depois do início.'
    return ''
}

function toPayload(form) {
    const reason = form.reason.trim() || null
    if (form.wholeDay) {
        return { startsAt: toFortalezaIso(`${form.date}T00:00`), endsAt: toFortalezaIso(`${addDays(form.date, 1)}T00:00`), reason }
    }
    const endDate = endsAtMidnight(form) ? addDays(form.date, 1) : form.date
    return { startsAt: toFortalezaIso(`${form.date}T${form.from}`), endsAt: toFortalezaIso(`${endDate}T${form.to}`), reason }
}

// Closes part of the agenda (lunch, day off) without touching working hours.
// The public page stops offering those times; existing customers block it (409).
export default function BlockDialog({ initialDate, today, onClose, onCreated }) {
    const [form, setForm] = useState({ date: initialDate, wholeDay: false, from: '', to: '', reason: '' })
    const [message, setMessage] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const fromRef = useRef(null)

    function update(field, value) {
        setForm((current) => ({ ...current, [field]: value }))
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
        <Dialog title="Bloquear horário" titleId="agenda-block-title" description="Feche um intervalo para almoço, folga ou compromisso. Ninguém consegue marcar nesse horário." onClose={onClose} initialFocusRef={fromRef}>
            <form className="dashboard-agenda__form" onSubmit={handleSubmit} noValidate>
                <label className="dashboard-agenda__field" htmlFor="block-date">
                    Dia
                    <DatePicker id="block-date" ariaLabel="Dia do bloqueio" min={today} max={addDays(today, MAX_BLOCK_DAYS_AHEAD)} value={form.date} onChange={(value) => update('date', value)} required />
                </label>

                <label className="agenda-block__whole-day">
                    <input type="checkbox" checked={form.wholeDay} onChange={(event) => update('wholeDay', event.target.checked)} />
                    Dia inteiro
                </label>

                {!form.wholeDay && (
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
                    <input id="block-reason" value={form.reason} maxLength={MAX_REASON_LENGTH} placeholder="Almoço, folga, médico..." aria-describedby="block-reason-help" onChange={(event) => update('reason', event.target.value)} />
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
