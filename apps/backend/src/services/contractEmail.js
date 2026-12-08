import { getAppOrigin } from '../config/billing.js'
import { LEGAL_DOCUMENT_VERSIONS } from '../config/legal.js'
import { GRACE_DAYS, firstPaymentRefund, planOf } from './billingRules.js'
import { getEmailConfig } from '../config/email.js'
import { sendEmail } from './resendClient.js'

// Immediate confirmation of the contract (Decreto 7.962/2013, art. 4º, III)
// with the summary and the terms the owner can keep (art. 4º, IV).

const PAYMENT_LABELS = { CREDIT_CARD: 'cartão de crédito (cobrado sozinho a cada renovação)', PIX: 'Pix (uma cobrança nova a cada renovação)' }
// Per plan: how the price reads and how often it renews.
const PLAN_TERMS = {
    1: { per: 'por mês', renews: 'todo mês' },
    6: { per: 'a cada 6 meses', renews: 'a cada 6 meses' },
    12: { per: 'por ano', renews: 'todo ano' }
}
const TIME_ZONE = 'America/Fortaleza'

function formatDate(isoDate) {
    if (!isoDate) return null
    const [year, month, day] = String(isoDate).slice(0, 10).split('-')
    return `${day}/${month}/${year}`
}

function formatPrice(value) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value).replace(/ /g, ' ')
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
}

function todayInFortaleza(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now)
}

/**
 * Pure: the confirmation e-mail. Lines are plain sentences so the same content
 * goes in the text and HTML versions.
 * planChange: the owner switched plans (same summary, saying the change applies from the next charge).
 * @param {{ name?: string, contractedOn: string, billingType?: string|null, plan?: string|null, nextChargeOn?: string|null, planChange?: boolean,
 *   withdrawalUntil?: string|null, appOrigin: string, versions?: { terms?: string|null, privacy?: string|null } }} data
 */
export function buildContractConfirmationEmail(data) {
    const firstName = (data.name || '').trim().split(/\s+/)[0]
    const greeting = firstName ? `Olá, ${firstName}!` : 'Olá!'
    const plan = planOf(data.plan)
    const terms = PLAN_TERMS[plan.months]
    const price = `${formatPrice(plan.price)} ${terms.per}`
    const versions = data.versions ?? {}
    // A published version links to its frozen copy, so the owner can always
    // reread exactly what was accepted (Decreto 7.962/2013, art. 4º, IV).
    const termsUrl = versions.terms ? `${data.appOrigin}/termos/versoes/${versions.terms}` : `${data.appOrigin}/termos`
    const privacyUrl = versions.privacy ? `${data.appOrigin}/privacidade/versoes/${versions.privacy}` : `${data.appOrigin}/privacidade`
    const billingUrl = `${data.appOrigin}/dashboard/settings?tab=billing`

    const summary = [
        ['Plano', `NAVAL ${plan.label}, ${price}, sem taxa de adesão`],
        [data.planChange ? 'Data da troca de plano' : 'Data da contratação', formatDate(data.contractedOn)],
        ['Forma de pagamento', PAYMENT_LABELS[data.billingType] ?? 'conforme escolhido no pagamento'],
        ['Renovação', `automática, ${terms.renews}, até você cancelar`],
        ...(data.nextChargeOn
            ? [[data.planChange ? 'Próxima cobrança, já no plano novo' : 'Próxima cobrança', formatDate(data.nextChargeOn)]]
            : [])
    ]
    const intro = data.planChange
        ? 'Registramos a troca do seu plano do NAVAL. Nada foi cobrado nem devolvido agora: o período já pago continua igual, e o plano novo vale a partir da próxima cobrança. Guarde este e-mail: ele resume o que vale agora.'
        : 'Recebemos a sua contratação do NAVAL. Guarde este e-mail: ele resume o que foi combinado.'

    const rules = [
        'Cancele quando quiser em Configurações → Assinatura, sem multa. O período já pago não é devolvido, e o acesso continua até o fim dele.',
        ...(data.withdrawalUntil
            ? [`Mudou de ideia? Até ${formatDate(data.withdrawalUntil)} você pode desistir e receber de volta o primeiro pagamento inteiro, pelo botão "Desistir e receber o reembolso" em Configurações → Assinatura.`]
            : []),
        `Com pagamento atrasado, depois de ${GRACE_DAYS} dias de tolerância o painel e a sua página de agendamento ficam bloqueados até o pagamento.`
    ]

    const documents = [
        ['Termos de Uso', termsUrl, versions.terms],
        ['Política de Privacidade', privacyUrl, versions.privacy]
    ]
    const documentLine = ([label, url, version]) => `${label}${version ? ` (versão ${version})` : ''}: ${url}`

    const text = [
        greeting,
        '',
        intro,
        '',
        ...summary.map(([label, value]) => `${label}: ${value}`),
        '',
        ...rules.map((rule) => `- ${rule}`),
        '',
        'Os documentos que valem para a sua assinatura:',
        ...documents.map(documentLine),
        '',
        `Sua assinatura: ${billingUrl}`,
        'Dúvidas? É só responder este e-mail.',
        '',
        'Você recebeu este e-mail porque assinou o NAVAL.'
    ].join('\n')

    const html = `<!doctype html>
<html lang="pt-BR"><body style="margin:0;padding:24px;background:#F6F3EE;font-family:Arial,Helvetica,sans-serif;color:#1B1916;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E2DBD0;border-radius:12px;padding:24px">
<p style="margin:0 0 16px;font-weight:bold;color:#94570F">NAVAL</p>
<p style="margin:0 0 12px">${escapeHtml(greeting)}</p>
<p style="margin:0 0 16px">${escapeHtml(intro)}</p>
<table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 16px">
${summary.map(([label, value]) => `<tr><td style="padding:6px 0;color:#675F55;width:45%">${escapeHtml(label)}</td><td style="padding:6px 0;font-weight:bold">${escapeHtml(value)}</td></tr>`).join('\n')}
</table>
<ul style="margin:0 0 16px;padding-left:20px">
${rules.map((rule) => `<li style="margin:0 0 8px">${escapeHtml(rule)}</li>`).join('\n')}
</ul>
<p style="margin:0 0 8px">Os documentos que valem para a sua assinatura:</p>
<ul style="margin:0 0 16px;padding-left:20px">
${documents.map(([label, url, version]) => `<li><a href="${escapeHtml(url)}" style="color:#94570F">${escapeHtml(label)}</a>${version ? ` (versão ${escapeHtml(version)})` : ''}</li>`).join('\n')}
</ul>
<p style="margin:0 0 16px"><a href="${escapeHtml(billingUrl)}" style="display:inline-block;padding:10px 16px;background:#94570F;color:#FFFFFF;border-radius:8px;text-decoration:none">Ver minha assinatura</a></p>
<p style="margin:0 0 16px">Dúvidas? É só responder este e-mail.</p>
<p style="margin:0;color:#675F55;font-size:13px">Você recebeu este e-mail porque assinou o NAVAL.</p>
</div></body></html>`

    const subject = data.planChange ? 'Seu plano do NAVAL foi alterado' : 'Confirmação da sua assinatura do NAVAL'
    return { subject, text, html }
}

/**
 * Best effort: sends the confirmation to the e-mail registered in the Asaas
 * customer (the one the owner signed up with). Never throws, so a mail
 * problem cannot undo or retry a payment that was already applied.
 * @returns {Promise<boolean>} whether the e-mail was sent
 */
export async function sendContractConfirmation({ asaas, customerId, billingType, plan, nextChargeOn, planChange = false, now = new Date() }) {
    try {
        const config = getEmailConfig()
        if (!config || !customerId) return false
        const customer = await asaas.getCustomer(customerId)
        if (!customer?.email) {
            console.error('[contract-email] cliente do Asaas sem e-mail', customerId)
            return false
        }
        const today = todayInFortaleza(now)
        const payments = (await asaas.listCustomerPayments(customerId))?.data
        const withdrawal = firstPaymentRefund(payments, today)
        const email = buildContractConfirmationEmail({
            name: customer.name,
            contractedOn: today,
            billingType,
            plan,
            planChange,
            nextChargeOn,
            withdrawalUntil: withdrawal?.until ?? null,
            appOrigin: getAppOrigin(),
            versions: LEGAL_DOCUMENT_VERSIONS
        })
        await sendEmail(config, { to: customer.email, ...email })
        return true
    } catch (error) {
        console.error(`[contract-email] ${error.message}`, error.cause?.message ?? error.cause?.status ?? '')
        return false
    }
}
