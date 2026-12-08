import { after, before, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const sent = []
let sendError = null

let configured = true

mock.module('../src/config/email.js', {
    namedExports: {
        getEmailConfig: () => (configured ? { apiKey: 're_test', from: 'NAVAL <nao-responda@appnaval.com>' } : null),
        getAppOrigin: () => 'https://app.naval.test'
    }
})

mock.module('../src/services/resendClient.js', {
    namedExports: {
        sendEmail: async (config, message) => {
            assert.equal(config.apiKey, 're_test')
            if (sendError) throw sendError
            sent.push(message)
        }
    }
})

let contractEmail
before(async () => {
    contractEmail = await import('../src/services/contractEmail.js')
})
after(() => mock.restoreAll())
beforeEach(() => {
    sent.length = 0
    sendError = null
    configured = true
})

const BASE = {
    name: 'José da Silva',
    contractedOn: '2026-12-04',
    billingType: 'CREDIT_CARD',
    nextChargeOn: '2027-01-04',
    withdrawalUntil: '2026-12-11',
    appOrigin: 'https://app.naval.test',
    versions: { terms: '2026-12-15', privacy: null }
}

test('resume o contrato: preço, data, forma de pagamento, renovação e próxima cobrança', () => {
    const { subject, text } = contractEmail.buildContractConfirmationEmail(BASE)

    assert.equal(subject, 'Confirmação da sua assinatura do NAVAL')
    assert.match(text, /^Olá, José!/)
    assert.match(text, /Plano: NAVAL Mensal, R\$ 35,00 por mês, sem taxa de adesão/)
    assert.match(text, /Data da contratação: 04\/12\/2026/)
    assert.match(text, /Forma de pagamento: cartão de crédito/)
    assert.match(text, /Renovação: automática, todo mês, até você cancelar/)
    assert.match(text, /Próxima cobrança: 04\/01\/2027/)
    assert.match(text, /O período já pago não é devolvido/)
    assert.match(text, /7 dias de tolerância/)
})

test('traz o prazo de arrependimento só quando ele existe', () => {
    assert.match(contractEmail.buildContractConfirmationEmail(BASE).text, /Até 11\/12\/2026 você pode desistir/)
    assert.doesNotMatch(contractEmail.buildContractConfirmationEmail({ ...BASE, withdrawalUntil: null }).text, /desistir/)
})

test('liga a cópia congelada da versão publicada e, sem versão, o texto atual', () => {
    const { text, html } = contractEmail.buildContractConfirmationEmail(BASE)
    assert.match(text, /Termos de Uso \(versão 2026-12-15\): https:\/\/app\.naval\.test\/termos\/versoes\/2026-12-15\n/)
    assert.match(text, /Política de Privacidade: https:\/\/app\.naval\.test\/privacidade\n/)
    assert.match(html, /href="https:\/\/app\.naval\.test\/termos\/versoes\/2026-12-15"/)
})

test('escapa o nome no HTML', () => {
    const { html } = contractEmail.buildContractConfirmationEmail({ ...BASE, name: '<script>x</script>' })
    assert.doesNotMatch(html, /<script>/)
    assert.match(html, /&lt;script&gt;/)
})

function fakeAsaas({ customer = { name: 'José da Silva', email: 'jose@example.com' }, payments = [] } = {}) {
    return {
        getCustomer: async () => customer,
        listCustomerPayments: async () => ({ data: payments })
    }
}

test('envia para o e-mail do cliente no Asaas, com o prazo de 7 dias do primeiro pagamento', async () => {
    const now = new Date('2026-12-04T15:00:00Z')
    const payments = [{ id: 'pay_1', status: 'CONFIRMED', value: 35, dateCreated: '2026-12-04', paymentDate: '2026-12-04' }]

    const ok = await contractEmail.sendContractConfirmation({ asaas: fakeAsaas({ payments }), customerId: 'cus_1', billingType: 'PIX', nextChargeOn: '2027-01-04', now })

    assert.equal(ok, true)
    assert.equal(sent.length, 1)
    assert.equal(sent[0].to, 'jose@example.com')
    assert.match(sent[0].text, /Até 11\/12\/2026 você pode desistir/)
    assert.match(sent[0].text, /Data da contratação: 04\/12\/2026/)
})

test('nunca lança: sem cliente, sem e-mail ou com falha no envio só registra no log', async () => {
    const originalError = console.error
    const logged = []
    console.error = (...args) => logged.push(args.join(' '))
    try {
        assert.equal(await contractEmail.sendContractConfirmation({ asaas: fakeAsaas(), customerId: null }), false)
        assert.equal(await contractEmail.sendContractConfirmation({ asaas: fakeAsaas({ customer: { name: 'X' } }), customerId: 'cus_1' }), false)
        sendError = new Error('RESEND_REQUEST_FAILED', { cause: { status: 500 } })
        assert.equal(await contractEmail.sendContractConfirmation({ asaas: fakeAsaas(), customerId: 'cus_1' }), false)
        const failingAsaas = { getCustomer: async () => { throw new Error('ASAAS_UNAVAILABLE') } }
        assert.equal(await contractEmail.sendContractConfirmation({ asaas: failingAsaas, customerId: 'cus_1' }), false)
    } finally {
        console.error = originalError
    }
    assert.equal(sent.length, 0)
    assert.equal(logged.length, 3)
})

test('sem RESEND_API_KEY não envia nem consulta o Asaas', async () => {
    configured = false
    let asked = false
    const asaas = { getCustomer: async () => { asked = true; return { email: 'x@y.test' } } }
    assert.equal(await contractEmail.sendContractConfirmation({ asaas, customerId: 'cus_1' }), false)
    assert.equal(asked, false)
    assert.equal(sent.length, 0)
})

test('plano anual: preço por ano e renovação todo ano', () => {
    const { text } = contractEmail.buildContractConfirmationEmail({ ...BASE, plan: 'yearly' })
    assert.match(text, /Plano: NAVAL Anual, R\$ 315,00 por ano, sem taxa de adesão/)
    assert.match(text, /Renovação: automática, todo ano, até você cancelar/)
})

test('plano semestral: preço a cada 6 meses', () => {
    const { text } = contractEmail.buildContractConfirmationEmail({ ...BASE, plan: 'semiannual' })
    assert.match(text, /Plano: NAVAL Semestral, R\$ 175,00 a cada 6 meses/)
    assert.match(text, /Renovação: automática, a cada 6 meses/)
})

test('troca de plano: assunto e texto próprios, valendo da próxima cobrança', () => {
    const { subject, text, html } = contractEmail.buildContractConfirmationEmail({ ...BASE, plan: 'yearly', planChange: true })
    assert.equal(subject, 'Seu plano do NAVAL foi alterado')
    assert.match(text, /Registramos a troca do seu plano/)
    assert.match(text, /Data da troca de plano: 04\/12\/2026/)
    assert.match(text, /Próxima cobrança, já no plano novo: 04\/01\/2027/)
    assert.match(text, /Plano: NAVAL Anual, R\$ 315,00 por ano/)
    assert.doesNotMatch(text, /Recebemos a sua contratação/)
    assert.match(html, /Registramos a troca do seu plano/)
})
