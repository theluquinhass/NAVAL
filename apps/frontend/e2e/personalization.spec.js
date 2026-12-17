import { expect, test } from '@playwright/test'
import { signInWithFakeSession } from './session.js'

const PROFILE = { id: 'shop-1', name: 'Barbearia do Zé', barberName: 'Zé', slug: 'barbearia-do-ze', phone: '11987654321' }
const EMPTY = { accent: null, welcomeMessage: null, coverPath: null, logoPath: null }

// Big PNG with two colours, made in the browser (same path as a real photo).
async function makePhoto(page) {
    const base64 = await page.evaluate(() => {
        const canvas = document.createElement('canvas')
        canvas.width = 1600
        canvas.height = 1600
        const context = canvas.getContext('2d')
        context.fillStyle = 'rgb(200, 30, 30)'
        context.fillRect(0, 0, 1600, 800)
        context.fillStyle = 'rgb(30, 30, 200)'
        context.fillRect(0, 800, 1600, 800)
        return canvas.toDataURL('image/png').split(',')[1]
    })
    return { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') }
}

// Width and height written in the JPEG frame header.
function jpegSize(buffer) {
    for (let offset = 2; offset < buffer.length;) {
        const marker = buffer[offset + 1]
        if (marker >= 0xc0 && marker <= 0xc2) return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) }
        offset += 2 + buffer.readUInt16BE(offset + 2)
    }
    return null
}

test('dono ajusta a foto de capa e o navegador envia um JPEG 1200x630 de até 300 KB', async ({ page }) => {
    let uploaded = null
    let saved = EMPTY
    await signInWithFakeSession(page, PROFILE)
    await page.route('**/api/profile/booking-page', (route) => route.fulfill({ json: { page: saved } }))
    await page.route('**/api/profile/booking-page/images/cover', (route) => {
        uploaded = { body: route.request().postDataBuffer(), type: route.request().headers()['content-type'] }
        saved = { ...EMPTY, coverPath: '/booking/barbearia-do-ze/images/cover?v=1' }
        return route.fulfill({ json: { page: saved } })
    })
    await page.route('**/api/booking/*/images/cover**', (route) => route.fulfill({ contentType: 'image/jpeg', body: uploaded.body }))

    await page.goto('/dashboard/finance')
    await expect(page.getByRole('heading', { level: 1, name: 'Financeiro' })).toBeVisible()
    const menu = page.getByRole('button', { name: 'Abrir menu de navegação' })
    if (await menu.isVisible()) await menu.click()
    await page.getByRole('link', { name: 'Personalização' }).click()
    await expect(page).toHaveURL(/\/dashboard\/personalization$/)
    await page.getByLabel('Arquivo: foto de capa').setInputFiles(await makePhoto(page))

    const dialog = page.getByRole('dialog', { name: 'Ajustar foto de capa' })
    const canvas = dialog.getByRole('img', { name: 'Como a foto vai ficar' })
    await expect(canvas).toBeVisible()
    const topPixel = () => canvas.evaluate((element) => [...element.getContext('2d').getImageData(600, 100, 1, 1).data])
    expect((await topPixel())[0]).toBeGreaterThan(150)

    // Dragging up shows the lower (blue) half.
    const box = await canvas.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 10)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y - 400, { steps: 5 })
    await page.mouse.up()
    expect((await topPixel())[2]).toBeGreaterThan(150)

    await dialog.getByRole('button', { name: 'Salvar foto' }).click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText('Foto de capa: foto salva. Já aparece na sua página.')).toBeVisible()

    expect(uploaded.type).toBe('image/jpeg')
    expect(uploaded.body.length).toBeLessThanOrEqual(300 * 1024)
    expect(jpegSize(uploaded.body)).toEqual({ width: 1200, height: 630 })
    await expect.poll(() => page.getByAltText('Sua foto de capa').evaluate((image) => image.naturalWidth)).toBe(1200)

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
})
