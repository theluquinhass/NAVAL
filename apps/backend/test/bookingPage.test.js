import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const USER = { id: '11111111-1111-4111-8111-111111111111' }
let access = { status: 'active', hasAccess: true }
let rpcResult
let images
let writes
let writeError

function table(name) {
    const result = () => ({
        barbershops: { data: { id: 'shop-1', slug: 'ze' }, error: null },
        booking_page_settings: { data: { accent: 'blue', welcome_message: 'Bem-vindo!' }, error: null },
        booking_page_images: { data: images, error: null }
    })[name]
    const query = {
        writing: false,
        select() { return this },
        eq(column, value) { if (this.writing) writes.at(-1).filters[column] = value; return this },
        single: async () => result(),
        maybeSingle: async () => result(),
        upsert(values, options) { this.writing = true; writes.push({ name, values, options, filters: {} }); return this },
        delete() { this.writing = true; writes.push({ name, deleted: true, filters: {} }); return this },
        then(resolve, reject) {
            return Promise.resolve(this.writing ? { error: writeError } : result()).then(resolve, reject)
        }
    }
    return query
}

const client = { from: table, rpc: async (name, args) => rpcResult(name, args) }
mock.module('../src/config/supabase.js', {
    namedExports: {
        createPublicClient: () => client,
        createUserClient: () => client,
        supabase: { auth: { getUser: async () => ({ data: { user: USER }, error: null }) } }
    }
})
mock.module('../src/services/billingAccessService.js', {
    namedExports: { getBillingAccess: async () => access, getOwnerBillingRow: async () => null, clearBillingAccessCache: () => {} }
})

const { cleanJpeg } = await import('../src/services/jpeg.js')
const { validateBookingPage } = await import('../src/validation/bookingPageValidation.js')
const { getPublicBookingImage, getPublicBookingPage } = await import('../src/services/bookingPageService.js')
const { bookingImageCache, createImageCache } = await import('../src/services/bookingImageCache.js')
const { clearProfileCache } = await import('../src/services/barbershopService.js')
const { default: app } = await import('../src/app.js')

const server = app.listen(0)
const base = () => `http://127.0.0.1:${server.address().port}`
after(() => { server.close(); mock.restoreAll() })

beforeEach(() => {
    clearProfileCache()
    bookingImageCache.clear()
    access = { status: 'active', hasAccess: true }
    images = []
    writes = []
    writeError = null
    rpcResult = () => ({ data: null, error: null })
})

function segment(marker, payload) {
    const header = Buffer.from([0xff, marker, 0, 0])
    header.writeUInt16BE(payload.length + 2, 2)
    return Buffer.concat([header, payload])
}

function jpeg({ width, height, extra = [], tail = Buffer.alloc(0), padding = 0 }) {
    const frame = Buffer.from([8, 0, 0, 0, 0, 1, 1, 0x11, 0])
    frame.writeUInt16BE(height, 1)
    frame.writeUInt16BE(width, 3)
    return Buffer.concat([
        Buffer.from([0xff, 0xd8]),
        segment(0xe0, Buffer.from('JFIF\0')),
        ...extra,
        segment(0xc0, frame),
        segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
        Buffer.from([1, 2, 3]), Buffer.alloc(padding, 1), Buffer.from([0xff, 0xd9]),
        tail
    ])
}

const COVER = { width: 1200, height: 630 }
const auth = { Authorization: 'Bearer token-dono' }
const sendImage = (kind, body, type = 'image/jpeg') => fetch(`${base()}/profile/booking-page/images/${kind}`, {
    method: 'PUT', headers: { ...auth, 'Content-Type': type }, body
})

test('cleanJpeg remove EXIF (localização), comentários e dados escondidos no fim', () => {
    const clean = jpeg(COVER)
    const dirty = jpeg({
        ...COVER,
        extra: [segment(0xe1, Buffer.from('Exif\0\0GPS-3.73,-38.52')), segment(0xfe, Buffer.from('segredo'))],
        tail: Buffer.from('<script>')
    })
    assert.deepEqual(cleanJpeg(dirty, COVER), clean)
})

test('cleanJpeg tira segunda foto, miniatura e dados entre ou depois das partes da imagem', () => {
    const scan = (bytes) => Buffer.concat([segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from(bytes)])
    const build = ({ extra = [], between = Buffer.alloc(0), tail = Buffer.alloc(0) } = {}) => {
        const base = jpeg({ ...COVER, extra })
        const head = base.subarray(0, base.length - 15)
        // Escaped FF and a restart marker belong to the image data.
        return Buffer.concat([head, scan([1, 0xff, 0x00, 2, 0xff, 0xd0, 3]), between, scan([4, 5]), Buffer.from([0xff, 0xd9]), tail])
    }
    const exif = segment(0xe1, Buffer.from('Exif\0\0GPS'))
    const clean = build()
    assert.deepEqual(cleanJpeg(clean, COVER), clean)
    assert.deepEqual(cleanJpeg(build({ between: exif }), COVER), clean)
    assert.deepEqual(cleanJpeg(build({ tail: jpeg({ ...COVER, extra: [exif] }) }), COVER), clean)
    assert.deepEqual(cleanJpeg(build({ extra: [segment(0xe0, Buffer.from('JFXX\0mini')), segment(0xe2, Buffer.from('MPF\0x'))] }), COVER), clean)
    const icc = segment(0xe2, Buffer.from('ICC_PROFILE\0cor'))
    assert.ok(cleanJpeg(build({ extra: [icc] }), COVER).includes(icc))
})

test('cleanJpeg recusa outro tamanho, outro formato e arquivo cortado', () => {
    const good = jpeg(COVER)
    assert.equal(cleanJpeg(jpeg({ width: 1200, height: 631 }), COVER), null)
    assert.equal(cleanJpeg(Buffer.from('<svg onload="alert(1)"/>'), COVER), null)
    assert.equal(cleanJpeg({}, COVER), null)
    for (let size = 0; size < good.length; size += 1) assert.equal(cleanJpeg(good.subarray(0, size), COVER), null, `${size} bytes`)
})

test('validateBookingPage aceita só as cores da lista e limita a mensagem', () => {
    assert.deepEqual(validateBookingPage({ accent: 'green', welcomeMessage: '  Olá,\n  pessoal ' }), { page: { accent: 'green', welcomeMessage: 'Olá, pessoal' } })
    assert.deepEqual(validateBookingPage({}), { page: { accent: null, welcomeMessage: null } })
    assert.ok(validateBookingPage({ accent: 'red;}body{' }).error)
    assert.ok(validateBookingPage({ welcomeMessage: 'a'.repeat(161) }).error)
    assert.ok(validateBookingPage({ welcomeMessage: 5 }).error)
    assert.ok(validateBookingPage([]).error)
    const messageOf = (welcomeMessage) => validateBookingPage({ welcomeMessage }).page.welcomeMessage
    assert.equal(messageOf('a\u0000b \ud83d \u202Etxt'), 'a b txt')
    assert.equal(messageOf('Corte 👨‍👩‍👧 ✂️'), 'Corte 👨‍👩‍👧 ✂️')
    assert.equal(messageOf('\u200b\u200b'), null)
})

test('GET /profile/booking-page devolve a página com o endereço das fotos', async () => {
    images = [{ kind: 'cover', updated_at: '2026-12-17T12:00:00.000Z' }]
    const response = await fetch(`${base()}/profile/booking-page`, { headers: auth })
    assert.equal(response.status, 200)
    assert.deepEqual((await response.json()).page, {
        accent: 'blue', welcomeMessage: 'Bem-vindo!',
        coverPath: `/booking/ze/images/cover?v=${Date.parse('2026-12-17T12:00:00.000Z')}`, logoPath: null
    })
})

test('PUT /profile/booking-page salva só na barbearia do dono', async () => {
    const response = await fetch(`${base()}/profile/booking-page`, {
        method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ accent: 'red', welcomeMessage: 'Oi', profile_id: 'outra' })
    })
    assert.equal(response.status, 200)
    assert.deepEqual(writes[0].values, { profile_id: 'shop-1', accent: 'red', welcome_message: 'Oi' })
})

test('PUT da foto grava o JPEG limpo; recusa foto inválida, grande demais ou de tipo desconhecido', async () => {
    const photo = jpeg(COVER)
    assert.equal((await sendImage('cover', photo)).status, 200)
    assert.deepEqual(writes[0].values, { profile_id: 'shop-1', kind: 'cover', image: `\\x${photo.toString('hex')}` })
    writes = []

    const invalid = await sendImage('logo', photo)
    assert.equal(invalid.status, 400)
    assert.equal((await invalid.json()).code, 'INVALID_IMAGE')
    assert.equal((await sendImage('cover', photo, 'image/png')).status, 400)

    const big = await sendImage('cover', jpeg({ ...COVER, padding: 310 * 1024 }))
    assert.equal(big.status, 413)
    assert.equal((await big.json()).code, 'IMAGE_TOO_LARGE')
    assert.equal((await sendImage('banner', photo)).status, 404)
    assert.equal(writes.length, 0)
})

test('DELETE remove só a foto pedida da barbearia do dono', async () => {
    const response = await fetch(`${base()}/profile/booking-page/images/logo`, { method: 'DELETE', headers: auth })
    assert.equal(response.status, 200)
    assert.deepEqual(writes[0].filters, { profile_id: 'shop-1', kind: 'logo' })
})

test('personalização exige login e assinatura; falha do banco vira 500 sem detalhes', async () => {
    assert.equal((await fetch(`${base()}/profile/booking-page`)).status, 401)

    writeError = { code: 'XX000', message: 'detalhe interno' }
    const original = console.error
    console.error = () => {}
    try {
        const failed = await sendImage('cover', jpeg(COVER))
        assert.equal(failed.status, 500)
        assert.doesNotMatch(await failed.text(), /detalhe interno/)
    } finally {
        console.error = original
    }

    access = { status: 'canceled', hasAccess: false }
    assert.equal((await sendImage('cover', jpeg(COVER))).status, 402)
})

test('foto pública: JPEG com cache; sem foto responde 404 sem cache', async () => {
    const photo = jpeg(COVER)
    // Postgres breaks base64 into lines.
    rpcResult = (name, args) => {
        assert.equal(name, 'get_public_booking_image')
        assert.deepEqual(args, { p_slug: 'ze', p_kind: 'cover' })
        return { data: photo.toString('base64').replace(/(.{10})/g, '$1\n'), error: null }
    }
    const response = await fetch(`${base()}/booking/ze/images/cover?v=1`)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'image/jpeg')
    assert.equal(response.headers.get('cache-control'), 'public, max-age=86400')
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), photo)

    rpcResult = () => ({ data: null, error: null })
    const missing = await fetch(`${base()}/booking/ze/images/cover`)
    assert.equal(missing.status, 404)
    assert.equal(missing.headers.get('cache-control'), 'no-store')
    assert.equal((await fetch(`${base()}/booking/ze/images/outra`)).status, 404)
})

test('foto pública: repete da memória, lê de novo na versão nova e esquece a removida', async () => {
    let reads = 0
    const photo = jpeg(COVER).toString('base64')
    rpcResult = () => { reads += 1; return { data: photo, error: null } }
    const get = async (query) => (await fetch(`${base()}/booking/ze/images/cover${query}`)).status
    assert.equal(await get('?v=1'), 200)
    assert.equal(await get('?v=1'), 200)
    assert.equal(reads, 1)
    await get('?v=2')
    assert.equal(reads, 2)

    await sendImage('cover', jpeg(COVER))
    assert.equal(await get('?v=1'), 200)
    assert.equal(reads, 3)

    await fetch(`${base()}/profile/booking-page/images/cover`, { method: 'DELETE', headers: auth })
    rpcResult = () => ({ data: null, error: null })
    assert.equal(await get('?v=1'), 404)
})

test('foto pública: versões inventadas no endereço não expulsam da memória as fotos de outras barbearias', async () => {
    const reads = {}
    const photo = jpeg(COVER).toString('base64')
    rpcResult = (name, args) => {
        reads[args.p_slug] = (reads[args.p_slug] ?? 0) + 1
        return { data: photo, error: null }
    }
    assert.ok(await getPublicBookingImage('ze', 'cover', '1'))
    for (let version = 1; version <= 120; version += 1) await getPublicBookingImage('outra', 'cover', String(version))
    assert.ok(await getPublicBookingImage('ze', 'cover', '1'))
    assert.equal(reads.ze, 1)
})

test('memória das fotos tem prazo e tamanho máximos', () => {
    let now = 0
    const cache = createImageCache({ ttlMs: 10, maxEntries: 2, now: () => now })
    for (const key of ['a', 'b', 'c']) cache.set(key, key)
    assert.deepEqual(['a', 'b', 'c'].map((key) => cache.get(key)), [null, 'b', 'c'])
    now = 10
    assert.equal(cache.get('c'), null)
})

test('foto pública: arquivo gravado direto no banco sem ser foto não é servido; endereço inválido é 404', async () => {
    rpcResult = () => ({ data: Buffer.from('\xff\xd8\xff<script>alert(1)</script>', 'latin1').toString('base64'), error: null })
    assert.equal((await fetch(`${base()}/booking/ze/images/logo`)).status, 404)
    rpcResult = () => { throw new Error('não deveria consultar o banco') }
    for (const slug of ['%00', 'Z%C3%A9', 'a'.repeat(81)]) {
        assert.equal((await fetch(`${base()}/booking/${slug}/images/logo`)).status, 404)
    }
})

test('página pública: falha ao ler a personalização não derruba o agendamento', async () => {
    const original = console.error
    console.error = () => {}
    try {
        rpcResult = () => ({ data: null, error: { code: 'PGRST202', message: 'função não existe' } })
        assert.equal(await getPublicBookingPage('ze'), null)
    } finally {
        console.error = original
    }
    rpcResult = () => ({ data: [{ accent: null, welcome_message: null, cover_version: null, logo_version: 7 }], error: null })
    assert.deepEqual(await getPublicBookingPage('ze'), { accent: null, welcomeMessage: null, coverPath: null, logoPath: '/booking/ze/images/logo?v=7' })
})

test('limites: HEAD conta como leitura, fotos não gastam o limite dos horários, envio é limitado', async () => {
    const head = () => fetch(`${base()}/booking/ze/images/cover`, { method: 'HEAD' })
    for (let i = 0; i < 125; i += 1) assert.equal((await head()).status, 404)
    assert.notEqual((await fetch(`${base()}/booking/ze/availability?date=x`)).status, 429)

    const statuses = []
    for (let i = 0; i < 21; i += 1) {
        statuses.push((await fetch(`${base()}/profile/booking-page/images/cover`, { method: 'DELETE', headers: auth })).status)
    }
    assert.equal(statuses.at(-1), 429)
})
