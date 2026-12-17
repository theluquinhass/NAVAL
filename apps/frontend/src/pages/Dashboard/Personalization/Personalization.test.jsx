// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/bookingPageApi.js', () => ({
    getBookingPage: vi.fn(), saveBookingPage: vi.fn(), uploadBookingImage: vi.fn(), removeBookingImage: vi.fn()
}))
vi.mock('../../../hooks/useProfile.js', () => ({ useProfile: () => ({ name: 'Barbearia do Zé', slug: 'ze' }) }))
vi.mock('../../../utils/photo.js', async (original) => ({
    ...await original(), loadPhoto: vi.fn(), drawPhoto: vi.fn(), canvasToJpeg: vi.fn()
}))

const api = await import('../../../services/bookingPageApi.js')
const photoUtils = await import('../../../utils/photo.js')
const { default: Personalization } = await import('./index.jsx')

const EMPTY = { accent: null, welcomeMessage: null, coverPath: null, logoPath: null }
const COVER = '/booking/ze/images/cover?v=1'

afterEach(() => vi.resetAllMocks())

async function openPanel(page = EMPTY) {
    api.getBookingPage.mockResolvedValue(page)
    const view = render(<Personalization />)
    await screen.findByLabelText(/Mensagem de boas-vindas/)
    return view
}

async function choosePhoto() {
    const bitmap = { close: vi.fn() }
    photoUtils.loadPhoto.mockResolvedValue({ bitmap, width: 2000, height: 1500, background: 'white' })
    const file = new File(['x'], 'foto.png', { type: 'image/png' })
    await act(async () => { fireEvent.change(screen.getByLabelText('Arquivo: foto de capa'), { target: { files: [file] } }) })
    return { bitmap, dialog: screen.getByRole('dialog', { name: 'Ajustar foto de capa' }) }
}

describe('Personalização', () => {
    it('mostra cor e mensagem na prévia antes de salvar, e salva as duas', async () => {
        const { container } = await openPanel()
        api.saveBookingPage.mockResolvedValue({ ...EMPTY, accent: 'green', welcomeMessage: 'Seja bem-vindo!' })

        fireEvent.click(screen.getByRole('radio', { name: 'Verde' }))
        fireEvent.change(screen.getByLabelText(/Mensagem de boas-vindas/), { target: { value: 'Seja bem-vindo!' } })
        expect(container.querySelector('.page-preview__page').dataset.accent).toBe('green')
        expect(container.querySelector('.booking__intro').textContent).toBe('Seja bem-vindo!')
        expect(screen.getByText('Alterações ainda não salvas.')).toBeTruthy()

        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar cor e mensagem' })) })
        expect(api.saveBookingPage).toHaveBeenCalledWith({ accent: 'green', welcomeMessage: 'Seja bem-vindo!' })
        expect(screen.getByRole('status').textContent).toMatch(/Cor e mensagem salvas/)
        expect(screen.queryByText('Alterações ainda não salvas.')).toBeNull()
    })

    it('envia a foto ajustada e mantém a mensagem que ainda não foi salva', async () => {
        await openPanel()
        fireEvent.change(screen.getByLabelText(/Mensagem de boas-vindas/), { target: { value: 'Rascunho' } })
        const jpeg = new Blob(['jpeg'])
        photoUtils.canvasToJpeg.mockResolvedValue(jpeg)
        api.uploadBookingImage.mockResolvedValue({ ...EMPTY, coverPath: COVER })

        const { bitmap, dialog } = await choosePhoto()
        fireEvent.change(within(dialog).getByRole('slider', { name: 'Zoom' }), { target: { value: '2' } })
        expect(photoUtils.drawPhoto.mock.lastCall[3]).toMatchObject({ zoom: 2 })
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar foto' })) })

        expect(api.uploadBookingImage).toHaveBeenCalledWith('cover', jpeg)
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(bitmap.close).toHaveBeenCalled()
        expect(screen.getByAltText('Sua foto de capa').getAttribute('src')).toBe(`/api${COVER}`)
        expect(screen.getByLabelText(/Mensagem de boas-vindas/).value).toBe('Rascunho')
    })

    it('falha no envio mantém o ajuste aberto para tentar de novo', async () => {
        await openPanel()
        photoUtils.canvasToJpeg.mockResolvedValue(new Blob(['jpeg']))
        api.uploadBookingImage.mockRejectedValue({ message: 'x', response: { status: 413, data: { error: 'A foto ficou grande demais. Escolha outra imagem.' } } })

        const { dialog } = await choosePhoto()
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar foto' })) })
        expect(within(dialog).getByRole('alert').textContent).toMatch(/grande demais/)
        expect(within(dialog).getByRole('button', { name: 'Salvar foto' }).disabled).toBe(false)
    })

    it('arquivo que não é foto mostra o motivo', async () => {
        await openPanel()
        photoUtils.loadPhoto.mockRejectedValue(new Error('PHOTO_UNREADABLE'))
        const file = new File(['x'], 'nota.pdf')
        await act(async () => { fireEvent.change(screen.getByLabelText('Arquivo: logo'), { target: { files: [file] } }) })
        expect(screen.getByRole('alert').textContent).toMatch(/JPG, PNG ou WebP/)
    })

    it('remove a foto só depois de confirmar', async () => {
        await openPanel({ ...EMPTY, coverPath: COVER })
        api.removeBookingImage.mockResolvedValue(EMPTY)
        fireEvent.click(screen.getByRole('button', { name: 'Remover foto de capa' }))
        expect(api.removeBookingImage).not.toHaveBeenCalled()
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remover foto' })) })
        expect(api.removeBookingImage).toHaveBeenCalledWith('cover')
        expect(screen.getByAltText('Imagem padrão do NAVAL')).toBeTruthy()
    })

    it('mostra o erro de carregamento', async () => {
        api.getBookingPage.mockRejectedValue({ response: { status: 500, data: {} } })
        render(<Personalization />)
        expect((await screen.findByRole('alert')).textContent).toMatch(/Não foi possível/)
    })
})
