import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getEmailConfig, isEmailConfigured } from '../src/config/email.js'

test('SMTP: porta 465 usa TLS direto, 587 usa STARTTLS; precisa de host e remetente', () => {
    const tls = getEmailConfig({ SMTP_HOST: 'smtp.test', SMTP_PORT: '465', EMAIL_FROM: 'NAVAL <nao-responda@naval.test>' })
    assert.equal(tls.secure, true)
    assert.equal(isEmailConfigured(tls), true)

    const starttls = getEmailConfig({ SMTP_HOST: 'smtp.test', EMAIL_FROM: 'x@naval.test' })
    assert.equal(starttls.port, 587)
    assert.equal(starttls.secure, false)
    assert.equal(starttls.replyTo, null)

    assert.equal(isEmailConfigured(getEmailConfig({ SMTP_HOST: 'smtp.test' })), false)
    assert.equal(isEmailConfigured(getEmailConfig({})), false)
})

test('sem SMTP configurado o envio falha com EMAIL_NOT_CONFIGURED, sem tentar conectar', async () => {
    const { sendEmail } = await import('../src/services/mailer.js')
    await assert.rejects(sendEmail({ to: 'a@b.test', subject: 's', text: 't', html: 'h' }, getEmailConfig({})), { message: 'EMAIL_NOT_CONFIGURED' })
})
