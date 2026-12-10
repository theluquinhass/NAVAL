import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const calls = []
const sentKeys = []
let trials = []
let processed = new Set()
let contacts = {}
let emailConfig = { apiKey: 'key', from: 'NAVAL <x@y>' }
let sendError = null
let listError = null

mock.module('../src/config/email.js', {
    namedExports: { getEmailConfig: () => emailConfig, getAppOrigin: () => 'https://appnaval.com' }
})
mock.module('../src/services/billingStore.js', {
    namedExports: {
        listTrialsEndingBetween: async (from, to) => {
            calls.push(['list', from, to])
            if (listError) throw listError
            return trials
        },
        hasProcessedEvent: async (id) => processed.has(id),
        recordEvent: async (event) => { calls.push(['record', event]); processed.add(event.id) }
    }
})
mock.module('../src/services/notificationStore.js', {
    namedExports: { getOwnerContact: async (id) => contacts[id] ?? null }
})
mock.module('../src/services/resendClient.js', {
    namedExports: {
        sendEmail: async (config, message) => {
            if (sendError) throw sendError
            calls.push(['send', message.to, message.subject])
            sentKeys.push(message.idempotencyKey)
        }
    }
})

const { sendTrialEndingReminders, trialReminderEventId } = await import('../src/services/trialReminder.js')
after(() => mock.restoreAll())

// 2027-01-04 09:00 em Fortaleza.
const NOW = new Date('2027-01-04T12:00:00.000Z')

beforeEach(() => {
    calls.length = 0
    sentKeys.length = 0
    trials = [{ barbershop_id: 'shop-1', current_period_end: '2027-01-07' }]
    processed = new Set()
    contacts = { 'shop-1': { email: 'dono@example.com', barbershopName: 'Barbearia do Zé' } }
    emailConfig = { apiKey: 'key', from: 'NAVAL <x@y>' }
    sendError = null
    listError = null
})

test('avisa uma vez os testes que terminam nos próximos 3 dias', async () => {
    const first = await sendTrialEndingReminders(NOW)

    assert.deepEqual(first, { sent: 1, failed: 0 })
    assert.deepEqual(calls.find(([name]) => name === 'list'), ['list', '2027-01-04', '2027-01-07'])
    assert.deepEqual(calls.find(([name]) => name === 'send'), ['send', 'dono@example.com', 'Seu teste grátis do NAVAL termina em 3 dias'])
    assert.deepEqual(calls.find(([name]) => name === 'record')[1], {
        id: trialReminderEventId('shop-1', '2027-01-07'),
        event: 'NAVAL_TRIAL_ENDING_REMINDER',
        barbershopId: 'shop-1'
    })

    calls.length = 0
    const second = await sendTrialEndingReminders(NOW)
    assert.deepEqual(second, { sent: 0, failed: 0 })
    assert.equal(calls.filter(([name]) => name === 'send').length, 0)
})

test('falha no envio não marca como avisado: tenta de novo na próxima rodada', async () => {
    sendError = new Error('RESEND_UNAVAILABLE')
    const originalError = console.error
    console.error = () => {}
    try {
        assert.deepEqual(await sendTrialEndingReminders(NOW), { sent: 0, failed: 1 })
    } finally {
        console.error = originalError
    }
    assert.equal(calls.filter(([name]) => name === 'record').length, 0)

    sendError = null
    assert.deepEqual(await sendTrialEndingReminders(NOW), { sent: 1, failed: 0 })
})

test('sem e-mail configurado não faz nada', async () => {
    emailConfig = null
    assert.deepEqual(await sendTrialEndingReminders(NOW), { sent: 0, failed: 0 })
    assert.equal(calls.length, 0)
})

test('dono sem e-mail é pulado sem erro e sem registro', async () => {
    contacts = {}
    assert.deepEqual(await sendTrialEndingReminders(NOW), { sent: 0, failed: 0 })
    assert.equal(calls.filter(([name]) => name === 'record').length, 0)
})

test('erro ao listar os testes não derruba o servidor', async () => {
    listError = new Error('BILLING_READ_FAILED')
    const originalError = console.error
    console.error = () => {}
    try {
        assert.deepEqual(await sendTrialEndingReminders(NOW), { sent: 0, failed: 0 })
    } finally {
        console.error = originalError
    }
})

test('usa o id do aviso como chave de idempotência no Resend (registro falho não reenvia o e-mail)', async () => {
    await sendTrialEndingReminders(NOW)

    assert.deepEqual(sentKeys, [trialReminderEventId('shop-1', '2027-01-07')])
})
