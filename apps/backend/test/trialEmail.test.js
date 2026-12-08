import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildTrialEndingEmail } from '../src/services/trialEmail.js'

const BASE = { barbershopName: 'Barbearia do Zé', lastFreeDay: '2027-01-07', appOrigin: 'https://appnaval.com' }

test('aviso de fim do teste traz o último dia, a falta de cobrança automática e o link para assinar', () => {
    const email = buildTrialEndingEmail({ ...BASE, daysLeft: 3 })

    assert.equal(email.subject, 'Seu teste grátis do NAVAL termina em 3 dias')
    assert.match(email.text, /Barbearia do Zé termina em 3 dias: o acesso vai até 07\/01\/2027, inclusive/)
    assert.match(email.text, /Nada é cobrado automaticamente/)
    assert.match(email.text, /mensal \(R\$\s35,00 por mês\)/)
    assert.match(email.text, /anual \(R\$\s315,00 por ano\)/)
    assert.match(email.text, /Assinar agora: https:\/\/appnaval\.com\/dashboard\/settings\?tab=billing/)
    assert.match(email.html, /href="https:\/\/appnaval\.com\/dashboard\/settings\?tab=billing"/)
})

test('assunto acompanha quantos dias faltam', () => {
    assert.equal(buildTrialEndingEmail({ ...BASE, daysLeft: 1 }).subject, 'Seu teste grátis do NAVAL termina amanhã')
    assert.equal(buildTrialEndingEmail({ ...BASE, daysLeft: 0 }).subject, 'Seu teste grátis do NAVAL termina hoje')
})

test('nome da barbearia é escapado no HTML', () => {
    const email = buildTrialEndingEmail({ ...BASE, barbershopName: '<script>x</script>', daysLeft: 2 })
    assert.doesNotMatch(email.html, /<script>/)
    assert.match(email.html, /&lt;script&gt;/)
})
