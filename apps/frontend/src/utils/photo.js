// Prepares a photo in the browser: the owner frames it, and the canvas writes a
// new JPEG with the exact size. Re-encoding also drops the GPS position that
// phones store in the file.
import { MAX_IMAGE_BYTES } from './bookingPage.js'

const MAX_FILE_BYTES = 30 * 1024 * 1024
const QUALITIES = [0.9, 0.82, 0.74, 0.66, 0.56, 0.46, 0.36]
const WHITE = 'rgb(255, 255, 255)'

export const CENTERED = { zoom: 1, x: 0.5, y: 0.5 }
export const MAX_ZOOM = 3

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

/** Zoom that shows the whole photo (1 = the photo fills the frame). */
export function minZoom(photo, frame) {
    const horizontal = frame.width / photo.width
    const vertical = frame.height / photo.height
    return Math.min(horizontal, vertical) / Math.max(horizontal, vertical)
}

/** Where the photo is drawn in the frame. x and y go from 0 (start) to 1 (end). */
export function placement(photo, frame, { zoom, x, y }) {
    const scale = Math.max(frame.width / photo.width, frame.height / photo.height) * zoom
    const width = photo.width * scale
    const height = photo.height * scale
    return { left: (frame.width - width) * x, top: (frame.height - height) * y, width, height }
}

/** New framing after dragging the photo by (dx, dy) frame pixels. */
export function dragged(photo, frame, crop, dx, dy) {
    const { width, height } = placement(photo, frame, crop)
    const move = (position, delta, free) => (Math.abs(free) < 1 ? position : clamp(position + delta / free, 0, 1))
    return { ...crop, x: move(crop.x, dx, frame.width - width), y: move(crop.y, dy, frame.height - height) }
}

// Colour around a photo that does not fill the frame: the colour of its own
// corner, so a logo blends in. White when the corner is transparent.
function cornerColor(bitmap) {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const context = canvas.getContext('2d')
    context.drawImage(bitmap, 0, 0, 1, 1, 0, 0, 1, 1)
    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data
    return alpha < 255 ? WHITE : `rgb(${red}, ${green}, ${blue})`
}

/** @returns {Promise<{ bitmap: ImageBitmap, width: number, height: number, background: string }>} */
export async function loadPhoto(file) {
    if (file.size > MAX_FILE_BYTES) throw new Error('PHOTO_TOO_LARGE')
    let bitmap
    try {
        // "from-image" applies the rotation phones store in the file.
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch (error) {
        throw new Error('PHOTO_UNREADABLE', { cause: error })
    }
    return { bitmap, width: bitmap.width, height: bitmap.height, background: cornerColor(bitmap) }
}

export function drawPhoto(canvas, photo, frame, crop) {
    const context = canvas.getContext('2d')
    const { left, top, width, height } = placement(photo, frame, crop)
    context.fillStyle = photo.background
    context.fillRect(0, 0, frame.width, frame.height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(photo.bitmap, left, top, width, height)
}

/** JPEG of the canvas, with the best quality that fits the size limit. */
export async function canvasToJpeg(canvas) {
    for (const quality of QUALITIES) {
        const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', quality) })
        if (!blob) break
        if (blob.size <= MAX_IMAGE_BYTES) return blob
    }
    throw new Error('PHOTO_NOT_ENCODED')
}

export function photoErrorMessage(error) {
    if (error.message === 'PHOTO_TOO_LARGE') return 'Esta foto tem mais de 30 MB. Escolha uma menor.'
    if (error.message === 'PHOTO_UNREADABLE') return 'Não foi possível abrir esta foto. Use uma imagem JPG, PNG ou WebP.'
    return 'Não foi possível preparar esta foto. Escolha outra imagem.'
}
