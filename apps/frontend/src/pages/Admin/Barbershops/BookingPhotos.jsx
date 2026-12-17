import { useState } from 'react'
import Dialog from '../../../components/ui/Dialog.jsx'
import { BOOKING_IMAGES, bookingImageUrl } from '../../../utils/bookingPage.js'
import { getErrorMessage } from '../../../utils/dashboard.js'

/** Photos the barbershop shows to the public, so the admin can remove improper ones. */
export default function BookingPhotos({ slug, photos, onRemove }) {
    const [confirming, setConfirming] = useState(null)
    const [removing, setRemoving] = useState(false)
    const [feedback, setFeedback] = useState(null)

    async function confirmRemoval() {
        setRemoving(true)
        setFeedback(null)
        try {
            await onRemove(confirming)
            setFeedback({ tone: 'success', text: 'Foto removida.' })
        } catch (error) {
            setFeedback({ tone: 'error', text: getErrorMessage(error, 'Não foi possível remover a foto.') })
        } finally {
            setRemoving(false)
            setConfirming(null)
        }
    }

    return (
        <section className="admin-panel" aria-labelledby="photos-heading">
            <h2 id="photos-heading" className="admin-panel__heading">Fotos da página de agendamento</h2>
            {feedback && (
                <p className={`admin-feedback admin-feedback--${feedback.tone}`} role={feedback.tone === 'error' ? 'alert' : 'status'}>{feedback.text}</p>
            )}
            {photos.length === 0 ? (
                <p className="admin-muted">Nenhuma foto enviada.</p>
            ) : (
                <ul className="admin-photos">
                    {photos.map(({ kind, updated_at: updatedAt }) => (
                        <li key={kind}>
                            <img
                                src={bookingImageUrl(`/booking/${encodeURIComponent(slug)}/images/${kind}?v=${Date.parse(updatedAt)}`)}
                                alt={`${BOOKING_IMAGES[kind].label} (não aparece se a assinatura estiver bloqueada)`}
                            />
                            <button type="button" className="admin-action-btn admin-action-btn--danger" onClick={() => setConfirming(kind)}>
                                Remover {BOOKING_IMAGES[kind].label.toLowerCase()}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {confirming && (
                <Dialog title="Remover esta foto?" titleId="admin-remove-photo-title" onClose={() => setConfirming(null)}>
                    <p>A foto sai da página de agendamento e da prévia do link. O barbeiro pode enviar outra. Use para conteúdo impróprio ou sem autorização.</p>
                    <div className="ui-dialog__actions">
                        <button className="ui-button ui-button--secondary" type="button" disabled={removing} onClick={() => setConfirming(null)}>Voltar</button>
                        <button className="ui-button ui-button--danger" type="button" disabled={removing} onClick={confirmRemoval}>
                            {removing ? 'Removendo...' : 'Remover foto'}
                        </button>
                    </div>
                </Dialog>
            )}
        </section>
    )
}
