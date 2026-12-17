import { after, mock, test } from 'node:test'
import assert from 'node:assert/strict'

let lookup = async () => ({ name: 'Barbearia do Zé', slug: 'ze' })

mock.module('../src/services/schedulingService.js', {
    namedExports: {
        getPublicBarbershopSummary: (slug) => lookup(slug),
        createPublicAppointment: async () => ({}),
        createPrivateAppointment: async () => ({}),
        getPublicBookingData: async () => ({}),
        getWorkingHours: async () => [],
        listAppointments: async () => [],
        saveWorkingHours: async () => []
    }
})
mock.module('../src/config/billing.js', {
    namedExports: { getAppOrigin: () => 'https://appnaval.com' }
})

const { bookingSharePage, genericSharePage } = await import('../src/services/sharePage.js')
const { getBookingShareController } = await import('../src/controllers/shareController.js')

after(() => mock.restoreAll())

function response() {
    return {
        statusCode: null, headers: {}, body: null,
        status(code) { this.statusCode = code; return this },
        set(name, value) { this.headers[name.toLowerCase()] = value; return this },
        send(body) { this.body = body; return this }
    }
}

test('página de prévia do agendamento traz o nome da barbearia nas meta tags', () => {
    const html = bookingSharePage({ name: 'Barbearia do Zé', slug: 'ze', appOrigin: 'https://appnaval.com' })
    assert.match(html, /<title>Agende na Barbearia do Zé · NAVAL<\/title>/)
    assert.match(html, /<meta property="og:title" content="Agende na Barbearia do Zé">/)
    assert.match(html, /<meta property="og:url" content="https:\/\/appnaval.com\/book\/ze">/)
    assert.match(html, /<meta property="og:image" content="https:\/\/appnaval.com\/og-image.png">/)
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/)
})

test('prévia usa a foto da barbearia quando ela existe', () => {
    const html = bookingSharePage({ name: 'Zé', slug: 'ze', coverPath: '/booking/ze/images/cover?v=7', appOrigin: 'https://appnaval.com' })
    assert.match(html, /<meta property="og:image" content="https:\/\/appnaval.com\/api\/booking\/ze\/images\/cover\?v=7">/)
    assert.doesNotMatch(html, /og-image\.png/)
})

test('escapa o nome e o slug (sem HTML injetado)', () => {
    const html = bookingSharePage({ name: '<script>alert(1)</script> & "Zé"', slug: 'a"b<c', appOrigin: 'https://appnaval.com' })
    assert.doesNotMatch(html, /<script>/)
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;Zé&quot;/)
    assert.match(html, /\/book\/a%22b%3Cc/)
})

test('rota de prévia responde HTML com cache curto', async () => {
    lookup = async () => ({ name: 'Barbearia do Zé', slug: 'ze' })
    const res = response()
    await getBookingShareController({ params: { slug: 'ze' } }, res)
    assert.equal(res.statusCode, 200)
    assert.match(res.headers['content-type'], /text\/html/)
    assert.equal(res.headers['cache-control'], 'public, max-age=300')
    assert.match(res.body, /Agende na Barbearia do Zé/)
})

test('barbearia inexistente ou erro na busca mostram a prévia genérica do NAVAL', async () => {
    lookup = async () => { throw new Error('BARBERSHOP_NOT_FOUND') }
    let res = response()
    await getBookingShareController({ params: { slug: 'nao-existe' } }, res)
    assert.equal(res.statusCode, 404)
    assert.equal(res.body, genericSharePage('https://appnaval.com'))

    lookup = async () => { throw new Error('PUBLIC_BARBERSHOP_LOOKUP_FAILED') }
    const originalError = console.error
    console.error = () => {}
    try {
        res = response()
        await getBookingShareController({ params: { slug: 'ze' } }, res)
    } finally {
        console.error = originalError
    }
    assert.equal(res.statusCode, 200)
    assert.match(res.body, /Gestão e agendamento online para barbearias/)
})
