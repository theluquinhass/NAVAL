import { useEffect, useRef, useState } from 'react'
import Dialog from '../../../components/ui/Dialog.jsx'
import { BOOKING_IMAGES } from '../../../utils/bookingPage.js'
import { canvasToJpeg, CENTERED, dragged, drawPhoto, MAX_ZOOM, minZoom, photoErrorMessage } from '../../../utils/photo.js'
import { getErrorMessage } from '../../../utils/dashboard.js'

function Slider({ id, label, ...props }) {
    return (
        <label className="photo-crop__slider" htmlFor={id}>
            {label}
            <input id={id} type="range" step="0.01" {...props} onChange={(event) => props.onChange(Number(event.target.value))} />
        </label>
    )
}

/** Frames the chosen photo: drag on the image or use the sliders (keyboard). */
export default function PhotoCropDialog({ kind, photo, onConfirm, onClose }) {
    const frame = BOOKING_IMAGES[kind]
    const canvasRef = useRef(null)
    const dragRef = useRef(null)
    const [crop, setCrop] = useState(CENTERED)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    useEffect(() => { drawPhoto(canvasRef.current, photo, frame, crop) }, [photo, frame, crop])

    function startDrag(event) {
        event.currentTarget.setPointerCapture(event.pointerId)
        dragRef.current = { x: event.clientX, y: event.clientY }
    }

    function drag(event) {
        const last = dragRef.current
        if (!last) return
        // The canvas is shown smaller than its real size.
        const ratio = frame.width / event.currentTarget.getBoundingClientRect().width
        const dx = (event.clientX - last.x) * ratio
        const dy = (event.clientY - last.y) * ratio
        dragRef.current = { x: event.clientX, y: event.clientY }
        setCrop((current) => dragged(photo, frame, current, dx, dy))
    }

    function stopDrag() {
        dragRef.current = null
    }

    async function confirm() {
        setSaving(true)
        setError('')
        try {
            await onConfirm(await canvasToJpeg(canvasRef.current))
        } catch (failure) {
            setError(failure.message.startsWith('PHOTO_')
                ? photoErrorMessage(failure)
                : getErrorMessage(failure, 'Não foi possível salvar a foto. Tente de novo.'))
            setSaving(false)
        }
    }

    const set = (field) => (value) => setCrop((current) => ({ ...current, [field]: value }))

    return (
        <Dialog
            wide
            title={`Ajustar ${frame.label.toLowerCase()}`}
            titleId="photo-crop-title"
            description="Arraste a foto ou use os controles para enquadrar. Para mostrar a foto inteira, diminua o zoom."
            onClose={() => { if (!saving) onClose() }}
        >
            <canvas
                ref={canvasRef}
                className={`photo-crop__canvas photo-crop__canvas--${kind}`}
                width={frame.width}
                height={frame.height}
                role="img"
                aria-label="Como a foto vai ficar"
                onPointerDown={startDrag}
                onPointerMove={drag}
                onPointerUp={stopDrag}
                onPointerCancel={stopDrag}
            />
            <div className="photo-crop__sliders">
                <Slider id="photo-crop-zoom" label="Zoom" min={Math.floor(minZoom(photo, frame) * 100) / 100} max={MAX_ZOOM} value={crop.zoom} onChange={set('zoom')} />
                <Slider id="photo-crop-x" label="Posição horizontal" min={0} max={1} value={crop.x} onChange={set('x')} />
                <Slider id="photo-crop-y" label="Posição vertical" min={0} max={1} value={crop.y} onChange={set('y')} />
            </div>
            {error && <p className="settings__feedback settings__feedback--error" role="alert">{error}</p>}
            <div className="ui-dialog__actions">
                <button className="ui-button ui-button--secondary" type="button" disabled={saving} onClick={onClose}>Voltar</button>
                <button className="ui-button ui-button--primary" type="button" disabled={saving} onClick={confirm}>
                    {saving ? 'Salvando...' : 'Salvar foto'}
                </button>
            </div>
        </Dialog>
    )
}
