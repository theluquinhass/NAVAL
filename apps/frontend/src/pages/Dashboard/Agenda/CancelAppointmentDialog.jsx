import { useRef, useState } from 'react'
import Dialog from '../../../components/ui/Dialog.jsx'
import Icon from '../../../components/ui/Icon.jsx'
import { appointmentCancellationMessage, brWhatsappNumber } from '../../../utils/calendarEvent.js'
import { whatsappUrl } from '../Customers/returnReminder.js'

const MAX_REASON_LENGTH = 300

function firstName(name) {
    return String(name ?? '').trim().split(/\s+/)[0] || 'o cliente'
}

// Cancels an appointment and lets the owner explain it to the customer on WhatsApp.
// The WhatsApp link only shows up after the cancellation succeeded, so the customer
// never hears about a cancellation that failed (and the browser does not block a
// window opened after the request).
export default function CancelAppointmentDialog({ appointment, barbershop, onCancel, onClose }) {
    const number = brWhatsappNumber(appointment.customer_phone)
    const name = firstName(appointment.customer_name)
    const [notifyCustomer, setNotifyCustomer] = useState(Boolean(number))
    const [reason, setReason] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [cancelled, setCancelled] = useState(false)
    const reasonRef = useRef(null)
    const backRef = useRef(null)
    const whatsappRef = useRef(null)

    // Escape and "×" must not drop the dialog mid-request: the WhatsApp step would be lost.
    function closeUnlessSubmitting() {
        if (!submitting) onClose()
    }

    async function handleSubmit(event) {
        event.preventDefault()
        setSubmitting(true)
        const willNotify = Boolean(number && notifyCustomer)
        // The next step already says "Agendamento cancelado": skip the toast over it.
        const ok = await onCancel({ quiet: willNotify })
        if (!ok) {
            setSubmitting(false)
            return
        }
        if (willNotify) setCancelled(true)
        else onClose()
    }

    if (cancelled) {
        const href = whatsappUrl(number, appointmentCancellationMessage({
            customerName: appointment.customer_name,
            barbershop,
            service: appointment.service?.name || 'Atendimento',
            startsAt: appointment.starts_at,
            reason
        }))
        return (
            <Dialog title="Agendamento cancelado" titleId="agenda-cancel-done-title" description={`Agora é só enviar a mensagem para ${name}. O WhatsApp abre com o texto pronto, e você ainda pode editar antes de enviar.`} onClose={onClose} initialFocusRef={whatsappRef}>
                <div className="ui-dialog__actions">
                    <button className="ui-button ui-button--secondary" type="button" onClick={onClose}>Agora não</button>
                    <a ref={whatsappRef} className="ui-button ui-button--primary" href={href} target="_blank" rel="noopener noreferrer" onClick={onClose}>
                        <Icon name="whatsapp" />Enviar no WhatsApp
                    </a>
                </div>
            </Dialog>
        )
    }

    return (
        <Dialog
            title={`Cancelar o agendamento de ${appointment.customer_name}?`}
            titleId="agenda-cancel-title"
            description='O horário fica livre para outro agendamento. Para remarcar, use "Remarcar" depois de cancelar.'
            onClose={closeUnlessSubmitting}
            initialFocusRef={number ? reasonRef : backRef}
        >
            <form className="dashboard-agenda__form" onSubmit={handleSubmit} noValidate>
                {number ? (
                    <>
                        <label className="agenda-block__whole-day">
                            <input type="checkbox" checked={notifyCustomer} onChange={(event) => setNotifyCustomer(event.target.checked)} />
                            Avisar {name} pelo WhatsApp
                        </label>
                        {notifyCustomer && (
                            <>
                                <label className="dashboard-agenda__field" htmlFor="cancel-reason">
                                    Motivo (opcional)
                                    <textarea
                                        ref={reasonRef}
                                        id="cancel-reason"
                                        className="agenda-cancel__reason"
                                        rows={3}
                                        value={reason}
                                        maxLength={MAX_REASON_LENGTH}
                                        placeholder="Ex.: fiquei doente e não vou abrir hoje."
                                        aria-describedby="cancel-reason-help"
                                        onChange={(event) => setReason(event.target.value)}
                                    />
                                </label>
                                <p className="dashboard-agenda__field-help" id="cancel-reason-help">Vai junto na mensagem, com o dia e o horário que foram cancelados.</p>
                            </>
                        )}
                    </>
                ) : (
                    <p className="dashboard-agenda__field-help">Este cliente não tem um celular válido cadastrado, então não dá para avisar pelo WhatsApp.</p>
                )}
                <div className="ui-dialog__actions">
                    <button ref={backRef} className="ui-button ui-button--secondary" type="button" onClick={onClose} disabled={submitting}>Voltar</button>
                    <button className="ui-button ui-button--danger" type="submit" disabled={submitting}>{submitting ? 'Cancelando...' : 'Cancelar agendamento'}</button>
                </div>
            </form>
        </Dialog>
    )
}
