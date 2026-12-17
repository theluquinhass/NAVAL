// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { canvasToJpeg, CENTERED, dragged, loadPhoto, minZoom, photoErrorMessage, placement } from './photo.js'
import { MAX_IMAGE_BYTES } from './bookingPage.js'

const FRAME = { width: 1200, height: 630 }
const TALL = { width: 600, height: 1200 }

describe('enquadramento da foto', () => {
    it('zoom 1 preenche o quadro; o zoom mínimo mostra a foto inteira, centralizada', () => {
        expect(placement(TALL, FRAME, CENTERED)).toEqual({ left: 0, top: -885, width: 1200, height: 2400 })
        const whole = placement(TALL, FRAME, { ...CENTERED, zoom: minZoom(TALL, FRAME) })
        expect(whole.height).toBeCloseTo(630)
        expect(whole.width).toBeCloseTo(315)
        expect(whole.left).toBeCloseTo(442.5)
        expect(minZoom(FRAME, FRAME)).toBe(1)
    })

    it('a foto acompanha o dedo e para na borda, com a foto maior ou menor que o quadro', () => {
        const before = placement(TALL, FRAME, CENTERED)
        const moved = dragged(TALL, FRAME, CENTERED, 50, 100)
        expect(placement(TALL, FRAME, moved).top).toBeCloseTo(before.top + 100)
        expect(moved.x).toBe(0.5)
        expect(placement(TALL, FRAME, dragged(TALL, FRAME, CENTERED, 0, 5000)).top).toBeCloseTo(0)

        const small = { ...CENTERED, zoom: minZoom(TALL, FRAME) }
        const left = placement(TALL, FRAME, small).left
        expect(placement(TALL, FRAME, dragged(TALL, FRAME, small, 80, 0)).left).toBeCloseTo(left + 80)
    })
})

describe('preparo do arquivo', () => {
    const canvasWithSizes = (sizes) => ({ toBlob: vi.fn((callback) => callback(sizes.length ? { size: sizes.shift() } : null)) })

    it('baixa a qualidade até caber no limite', async () => {
        const canvas = canvasWithSizes([MAX_IMAGE_BYTES + 2, MAX_IMAGE_BYTES + 1, MAX_IMAGE_BYTES])
        expect((await canvasToJpeg(canvas)).size).toBe(MAX_IMAGE_BYTES)
        const qualities = canvas.toBlob.mock.calls.map(([, , quality]) => quality)
        expect(qualities).toEqual([...qualities].sort((a, b) => b - a))
    })

    it('avisa quando a foto não abre, é enorme ou não pôde ser gerada', async () => {
        vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('decode')))
        const unreadable = await loadPhoto({ size: 10 }).catch((error) => error)
        expect(photoErrorMessage(unreadable)).toMatch(/JPG, PNG ou WebP/)
        const large = await loadPhoto({ size: 31 * 1024 * 1024 }).catch((error) => error)
        expect(photoErrorMessage(large)).toMatch(/30 MB/)
        await expect(canvasToJpeg(canvasWithSizes([]))).rejects.toThrow('PHOTO_NOT_ENCODED')
        vi.unstubAllGlobals()
    })
})
