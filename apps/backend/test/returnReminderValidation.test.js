import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
    DEFAULT_REMINDER_TEMPLATE,
    REMINDER_OPT_OUT_NOTICE,
    validateAppointmentStatusPayload,
    validateOptOutPayload,
    validateReminderPayload,
    validateReminderTemplate,
    validateReturnReminderSettings,
    validateReturnStatusFilter
} from '../src/validation/returnReminderValidation.js'

const KEY = '8d8c9f3a-59f0-4d8c-9f0a-112233445566'

test('return status filter accepts only "due" or nothing', () => {
    assert.deepEqual(validateReturnStatusFilter(undefined), { returnStatus: null })
    assert.deepEqual(validateReturnStatusFilter(''), { returnStatus: null })
    assert.deepEqual(validateReturnStatusFilter('due'), { returnStatus: 'due' })
    assert.match(validateReturnStatusFilter('notified').error, /returnStatus=due/)
})

test('the default template is itself valid', () => {
    assert.deepEqual(validateReminderTemplate(DEFAULT_REMINDER_TEMPLATE), { template: DEFAULT_REMINDER_TEMPLATE })
})

test('templates must contain {link}, known variables only and at most 600 chars', () => {
    assert.match(validateReminderTemplate('Oi {nome}, volte logo!').error, /\{link\}/)
    assert.match(validateReminderTemplate('Oi {telefone}: {link}').error, /\{telefone\}/)
    assert.match(validateReminderTemplate(`{link} ${'a'.repeat(600)}`).error, /600/)
    assert.match(validateReminderTemplate('   ').error, /mensagem padrão/)
    assert.deepEqual(validateReminderTemplate('  Oi {nome}: {link}  '), { template: 'Oi {nome}: {link}' })
    assert.deepEqual(validateReminderTemplate(null), { template: null })
})

test('settings require an integer interval between 1 and 365', () => {
    for (const days of [0, 366, 1.5, '30', null]) {
        assert.match(validateReturnReminderSettings({ returnIntervalDays: days }).error, /1 a 365/)
    }
    assert.deepEqual(
        validateReturnReminderSettings({ returnIntervalDays: 45, reminderTemplate: 'Volte: {link}' }),
        { settings: { returnIntervalDays: 45, reminderTemplate: 'Volte: {link}' } }
    )
    assert.deepEqual(
        validateReturnReminderSettings({ returnIntervalDays: 30 }),
        { settings: { returnIntervalDays: 30, reminderTemplate: null } }
    )
    assert.match(validateReturnReminderSettings({ returnIntervalDays: 30, extra: 1 }).error, /não permitidos/)
})

test('reminder payload needs a message and a uuid idempotency key', () => {
    assert.match(validateReminderPayload({ message: ' ', idempotencyKey: KEY }).error, /mensagem/)
    assert.match(validateReminderPayload({ message: `Oi ${REMINDER_OPT_OUT_NOTICE}`, idempotencyKey: 'abc' }).error, /idempotência/)
    assert.match(validateReminderPayload({ message: 'a'.repeat(1001), idempotencyKey: KEY }).error, /1000/)
    assert.deepEqual(
        validateReminderPayload({ message: ` Oi, Ana!\n\n${REMINDER_OPT_OUT_NOTICE} `, idempotencyKey: KEY.toUpperCase() }),
        { payload: { message: `Oi, Ana!\n\n${REMINDER_OPT_OUT_NOTICE}`, idempotencyKey: KEY } }
    )
})

test('opt-out and appointment status payloads are strict', () => {
    assert.deepEqual(validateOptOutPayload({ remindersOptOut: true }), { payload: { remindersOptOut: true } })
    assert.match(validateOptOutPayload({ remindersOptOut: 'sim' }).error, /verdadeiro ou falso/)
    assert.deepEqual(validateAppointmentStatusPayload({ status: 'no_show' }), { status: 'no_show' })
    assert.deepEqual(validateAppointmentStatusPayload({ status: 'confirmed' }), { status: 'confirmed' })
    assert.deepEqual(validateAppointmentStatusPayload({ status: 'cancelled' }), { status: 'cancelled' })
    assert.match(validateAppointmentStatusPayload({ status: 'deleted' }).error, /cancelled/)
})

test('every recorded reminder must end with the fixed opt-out notice', () => {
    assert.match(validateReminderPayload({ message: 'Oi, Ana! Volte logo.', idempotencyKey: KEY }).error, /parar de receber/)
    assert.match(
        validateReminderPayload({ message: `${REMINDER_OPT_OUT_NOTICE} Oi, Ana!`, idempotencyKey: KEY }).error,
        /parar de receber/
    )
})

test('the default template leaves the opt-out notice to the fixed text', () => {
    assert.ok(!DEFAULT_REMINDER_TEMPLATE.includes(REMINDER_OPT_OUT_NOTICE))
    assert.match(REMINDER_OPT_OUT_NOTICE, /não quiser mais receber/)
})
