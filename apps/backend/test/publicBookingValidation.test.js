import { after, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const publicCalls = []
const availabilityCalls = []
let getUserCalls = 0
let publicError = null

mock.module('../src/config/supabase.js', {
    namedExports: {
        supabase: {
            auth: {
                async getUser() {
                    getUserCalls += 1
                    return { data: { user: { id: 'user-1' } }, error: null }
                }
            }
        },
        createUserClient: (token) => ({ accessToken: token }),
        createPublicClient: () => ({})
    }
})

mock.module('../src/services/schedulingService.js', {
    namedExports: {
        getPublicBarbershopSummary: async () => ({ name: 'Barbearia', slug: 'barbearia' }),
        createPrivateAppointment: async () => ({}),
        createPublicAppointment: async (slug, payload) => {
            publicCalls.push({ slug, payload })
            if (publicError) throw publicError
            return { id: 'appointment-1' }
        },
        getPublicBookingData: async (slug, date, serviceId) => {
            availabilityCalls.push({ slug, date, serviceId })
            return { services: [{ id: 'service-1' }], slots: [] }
        },
        getWorkingHours: async () => [],
        listAppointments: async () => [],
        saveWorkingHours: async () => []
    }
})

function response() {
    return {
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code
            return this
        },
        json(payload) {
            this.body = payload
            return this
        }
    }
}

after(() => mock.restoreAll())

test('public availability rejects impossible calendar dates and invalid service ids', async () => {
    const { getPublicAvailabilityController } = await import('../src/controllers/schedulingController.js')

    for (const query of [
        { date: '2026-99-99' },
        { date: '2026-02-30' },
        { date: '2026-11-25', serviceId: 'not-a-uuid' }
    ]) {
        const res = response()
        await getPublicAvailabilityController(
            { params: { slug: 'naval' }, query },
            res
        )
        assert.equal(res.statusCode, 400)
        assert.equal(res.body.code, 'VALIDATION_ERROR')
    }
})

test('public availability treats a missing or empty serviceId as absent and still returns the catalog', async () => {
    const { getPublicAvailabilityController } = await import('../src/controllers/schedulingController.js')

    for (const query of [
        { date: '2026-11-25' },
        { date: '2026-11-25', serviceId: '' }
    ]) {
        availabilityCalls.length = 0
        const res = response()
        await getPublicAvailabilityController({ params: { slug: 'naval' }, query }, res)

        assert.equal(res.statusCode, 200)
        assert.deepEqual(res.body.services, [{ id: 'service-1' }])
        assert.deepEqual(availabilityCalls, [{ slug: 'naval', date: '2026-11-25', serviceId: undefined }])
    }
})

test('public booking validates customer data before recording an appointment', async () => {
    const { postPublicAppointmentController } = await import('../src/controllers/schedulingController.js')

    const invalid = {
        customerName: 'Ana',
        customerPhone: 'x',
        serviceId: '8d8c9f3a-59f0-4d8c-9f0a-112233445566',
        startsAt: '2026-11-26T13:30:00.000Z'
    }
    const badRequest = response()
    await postPublicAppointmentController({ params: { slug: 'naval' }, body: invalid }, badRequest)
    assert.equal(badRequest.statusCode, 400)
    assert.equal(publicCalls.length, 0)

    publicCalls.length = 0
    const valid = response()
    await postPublicAppointmentController({
        params: { slug: 'naval' },
        body: { ...invalid, customerPhone: '+55 (85) 99999-1234' }
    }, valid)
    assert.equal(valid.statusCode, 201)
    assert.equal(publicCalls.length, 1)
    assert.equal(publicCalls[0].slug, 'naval')
    assert.equal(publicCalls[0].payload.customerPhone, '+55 (85) 99999-1234')
})

test('a plain authResolved property cannot bypass authentication', async () => {
    const { default: authMiddleware } = await import('../src/middlewares/authMiddleware.js')

    const req = {
        headers: { authorization: 'Bearer valid-token' },
        authResolved: true
    }
    const headers = {}
    const res = {
        status(code) { this.statusCode = code; return this },
        json(payload) { this.body = payload; return this },
        setHeader(name, value) { headers[name] = value },
        getHeader(name) { return headers[name] }
    }
    let called = false

    await authMiddleware(req, res, () => { called = true })

    assert.equal(called, true)
    assert.equal(getUserCalls, 1)
    assert.equal(req.user.id, 'user-1')
})

test('agendamento público exige DDD; o do painel não', async () => {
    const { postPublicAppointmentController, postPrivateAppointmentController } = await import('../src/controllers/schedulingController.js')
    const body = {
        customerName: 'Ana',
        customerPhone: '98765-4321',
        serviceId: '8d8c9f3a-59f0-4d8c-9f0a-112233445566',
        startsAt: '2026-12-10T13:00:00.000Z'
    }

    publicCalls.length = 0
    const publicRes = response()
    await postPublicAppointmentController({ params: { slug: 'naval' }, body }, publicRes)
    assert.equal(publicRes.statusCode, 400)
    assert.equal(publicRes.body.code, 'VALIDATION_ERROR')
    assert.equal(publicRes.body.error, 'Informe o telefone com DDD. Ex.: (11) 98765-4321.')
    assert.equal(publicCalls.length, 0)

    const privateRes = response()
    await postPrivateAppointmentController({ accessToken: 't', user: { id: 'user-1' }, body }, privateRes)
    assert.equal(privateRes.statusCode, 201)
})

const BOOKING = {
    customerName: 'Ana',
    customerPhone: '(11) 98765-4321',
    serviceId: '8d8c9f3a-59f0-4d8c-9f0a-112233445566',
    startsAt: '2026-12-10T13:00:00.000Z'
}

test('honeypot preenchido (robô) recusa sem gravar; vazio segue normal', async () => {
    const { postPublicAppointmentController } = await import('../src/controllers/schedulingController.js')

    publicCalls.length = 0
    const botRes = response()
    await postPublicAppointmentController({ params: { slug: 'naval' }, body: { ...BOOKING, website: 'https://spam.test' } }, botRes)
    assert.equal(botRes.statusCode, 400)
    assert.equal(botRes.body.code, 'BOOKING_REJECTED')
    assert.equal(publicCalls.length, 0)

    const humanRes = response()
    await postPublicAppointmentController({ params: { slug: 'naval' }, body: { ...BOOKING, website: '' } }, humanRes)
    assert.equal(humanRes.statusCode, 201)
    assert.deepEqual(publicCalls[0].payload, BOOKING)
})

test('o painel do dono não aceita o campo do honeypot', async () => {
    const { postPrivateAppointmentController } = await import('../src/controllers/schedulingController.js')
    const res = response()
    await postPrivateAppointmentController({ accessToken: 't', user: { id: 'user-1' }, body: { ...BOOKING, website: '' } }, res)
    assert.equal(res.statusCode, 400)
})

test('limite de agendamentos por telefone vira 429 com mensagem para o cliente', async () => {
    const { postPublicAppointmentController } = await import('../src/controllers/schedulingController.js')
    publicError = new Error('APPOINTMENT_CREATE_FAILED', { cause: { code: 'PT429', message: 'limite' } })
    const originalError = console.error
    console.error = () => {}
    try {
        const res = response()
        await postPublicAppointmentController({ params: { slug: 'naval' }, body: BOOKING }, res)
        assert.equal(res.statusCode, 429)
        assert.deepEqual(res.body, {
            error: 'Este telefone já tem 3 horários marcados nesta barbearia. Para marcar outro, fale direto com a barbearia.',
            code: 'BOOKING_LIMIT_REACHED'
        })
    } finally {
        console.error = originalError
        publicError = null
    }
})

test('rajada de agendamentos na barbearia vira 429 com mensagem para o cliente', async () => {
    const { postPublicAppointmentController } = await import('../src/controllers/schedulingController.js')
    publicError = new Error('APPOINTMENT_CREATE_FAILED', { cause: { code: 'PT430', message: 'rajada' } })
    const originalError = console.error
    console.error = () => {}
    try {
        const res = response()
        await postPublicAppointmentController({ params: { slug: 'naval' }, body: BOOKING }, res)
        assert.equal(res.statusCode, 429)
        assert.deepEqual(res.body, {
            error: 'Muitos agendamentos nesta barbearia agora. Tente novamente em alguns minutos.',
            code: 'BOOKING_RATE_LIMITED'
        })
    } finally {
        console.error = originalError
        publicError = null
    }
})

test('horário além de 90 dias responde 400 com mensagem clara', async () => {
    const { postPublicAppointmentController } = await import('../src/controllers/schedulingController.js')
    publicError = new Error('BOOKING_TOO_FAR')
    const originalError = console.error
    console.error = () => {}
    try {
        const res = response()
        await postPublicAppointmentController({ params: { slug: 'naval' }, body: BOOKING }, res)
        assert.equal(res.statusCode, 400)
        assert.deepEqual(res.body, { error: 'Escolha um horário nos próximos 90 dias.', code: 'BOOKING_TOO_FAR' })
    } finally {
        console.error = originalError
        publicError = null
    }
})
