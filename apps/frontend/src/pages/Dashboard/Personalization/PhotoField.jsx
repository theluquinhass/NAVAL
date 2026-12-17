import { useRef, useState } from 'react'
import PhotoCropDialog from './PhotoCropDialog.jsx'
import Dialog from '../../../components/ui/Dialog.jsx'
import Feedback from '../Settings/SettingsFeedback.jsx'
import { removeBookingImage, uploadBookingImage } from '../../../services/bookingPageApi.js'
import { BOOKING_IMAGES, bookingImageUrl } from '../../../utils/bookingPage.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { loadPhoto, photoErrorMessage } from '../../../utils/photo.js'

// Listing the formats makes iPhones convert HEIC photos to JPEG.
const ACCEPTED = 'image/jpeg,image/png,image/webp'

/** One photo of the booking page: choose, frame, replace and remove. Saves at once. */
export default function PhotoField({ kind, hint, path, onChange }) {
    const { label } = BOOKING_IMAGES[kind]
    const inputRef = useRef(null)
    const [photo, setPhoto] = useState(null)
    const [confirmingRemoval, setConfirmingRemoval] = useState(false)
    const [busy, setBusy] = useState(false)
    const [feedback, setFeedback] = useState(null)

    async function choose(event) {
        const [file] = event.target.files
        // Lets the owner pick the same file again after closing the dialog.
        event.target.value = ''
        if (!file) return
        setFeedback(null)
        setBusy(true)
        try {
            setPhoto(await loadPhoto(file))
        } catch (error) {
            setFeedback({ type: 'error', text: photoErrorMessage(error) })
        } finally {
            setBusy(false)
        }
    }

    function closePhoto() {
        photo?.bitmap.close?.()
        setPhoto(null)
    }

    async function upload(jpeg) {
        onChange(await uploadBookingImage(kind, jpeg))
        closePhoto()
        setFeedback({ type: 'success', text: `${label}: foto salva. Já aparece na sua página.` })
    }

    async function remove() {
        setBusy(true)
        setFeedback(null)
        try {
            onChange(await removeBookingImage(kind))
            setFeedback({ type: 'success', text: `${label}: foto removida.` })
        } catch (error) {
            setFeedback({ type: 'error', text: getErrorMessage(error, 'Não foi possível remover a foto.') })
        } finally {
            setBusy(false)
            setConfirmingRemoval(false)
        }
    }

    return (
        <section className="photo-field" aria-labelledby={`photo-${kind}-title`}>
            <h3 id={`photo-${kind}-title`}>{label}</h3>
            <p id={`photo-${kind}-hint`} className="photo-field__hint">{hint}</p>
            <Feedback value={feedback} />
            <div className="photo-field__row">
                {path
                    ? <img className={`photo-field__image photo-field__image--${kind}`} src={bookingImageUrl(path)} alt={`${label} atual`} />
                    : <span className={`photo-field__image photo-field__image--${kind} photo-field__image--empty`}>Sem foto</span>}
                <div className="photo-field__actions">
                    <button className="ui-button ui-button--secondary" type="button" disabled={busy} aria-describedby={`photo-${kind}-hint`} onClick={() => inputRef.current.click()}>
                        {path ? 'Trocar' : 'Escolher'} {label.toLowerCase()}
                    </button>
                    {path && (
                        <button className="ui-button ui-button--ghost" type="button" disabled={busy} onClick={() => setConfirmingRemoval(true)}>
                            Remover {label.toLowerCase()}
                        </button>
                    )}
                </div>
                <input ref={inputRef} type="file" accept={ACCEPTED} aria-label={`Arquivo: ${label.toLowerCase()}`} hidden onChange={choose} />
            </div>
            {photo && <PhotoCropDialog kind={kind} photo={photo} onConfirm={upload} onClose={closePhoto} />}
            {confirmingRemoval && (
                <Dialog title={`Remover ${label.toLowerCase()}?`} titleId="photo-remove-title" onClose={() => setConfirmingRemoval(false)}>
                    <p>Seus clientes deixam de ver esta foto. Você pode enviar outra quando quiser.</p>
                    <div className="ui-dialog__actions">
                        <button className="ui-button ui-button--secondary" type="button" disabled={busy} onClick={() => setConfirmingRemoval(false)}>Voltar</button>
                        <button className="ui-button ui-button--danger" type="button" disabled={busy} onClick={remove}>{busy ? 'Removendo...' : 'Remover foto'}</button>
                    </div>
                </Dialog>
            )}
        </section>
    )
}
