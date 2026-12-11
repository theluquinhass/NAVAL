import { after, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const calls = []

mock.module('../src/services/schedulingService.js', {
    namedExports: {
        listAppointments: async (...args) => {
            calls.push(args)
            return { rows: [{ id: 'a1' }], count: 1 }
        },
        getPublicBarbershopSummary: async () => ({}),
        createPrivateAppointment: async () => ({}),
        createPublicAppointment: async () => ({}),
        getPublicBookingData: async () => ({}),
        getWorkingHours: async () => [],
        saveWorkingHours: async () => []
    }
})

// The controller imports config/supabase.js, which builds a client from the
// env at import time; mock it so the test does not need a real .env.
mock.module('../src/config/supabase.js', {
    namedExports: {
        createUserClient: () => ({}),
        createPublicClient: () => ({}),
        supabase: {}
    }
})

const { getAppointmentsController } = await import('../src/controllers/schedulingController.js')

after(() => mock.restoreAll())

function response() {
    return {
        statusCode: null, body: null, headers: {},
        status(code) { this.statusCode = code; return this },
        json(body) { this.body = body; return this },
        setHeader(name, value) { this.headers[name] = value }
    }
}

const RANGE = { from: '2026-12-01T03:00:00.000Z', to: '2026-12-04T03:00:00.000Z' }

test('unpaid=true pede só os agendamentos sem pagamento', async () => {
    calls.length = 0
    const res = response()
    await getAppointmentsController({ accessToken: 't', user: { id: 'u1' }, query: { ...RANGE, unpaid: 'true' } }, res)

    assert.equal(res.statusCode, 200)
    assert.deepEqual(res.body, { appointments: [{ id: 'a1' }] })
    assert.deepEqual(calls[0][5], { withCount: true, unpaid: true })
})

test('sem o filtro continua listando tudo; valor inválido é recusado', async () => {
    calls.length = 0
    await getAppointmentsController({ accessToken: 't', user: { id: 'u1' }, query: RANGE }, response())
    assert.deepEqual(calls[0][5], { withCount: true, unpaid: false })

    const res = response()
    await getAppointmentsController({ accessToken: 't', user: { id: 'u1' }, query: { ...RANGE, unpaid: 'sim' } }, res)
    assert.equal(res.statusCode, 400)
    assert.equal(res.body.code, 'VALIDATION_ERROR')
})
