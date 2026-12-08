import { PLANS } from './billingRules.js'

// "Your free trial is ending" e-mail to the owner (same plain look as the
// contract confirmation). Pure: no I/O, so it is tested on its own.

function formatDate(isoDate) {
    const [year, month, day] = String(isoDate).slice(0, 10).split('-')
    return `${day}/${month}/${year}`
}

function formatPrice(value) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value).replace(/ /g, ' ')
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
}

function whenItEnds(daysLeft) {
    if (daysLeft <= 0) return 'termina hoje'
    if (daysLeft === 1) return 'termina amanhã'
    return `termina em ${daysLeft} dias`
}

/**
 * @param {{ barbershopName: string, lastFreeDay: string, daysLeft: number, appOrigin: string }} data
 *   lastFreeDay: 'YYYY-MM-DD', the last day with access (inclusive)
 * @returns {{ subject: string, text: string, html: string }}
 */
export function buildTrialEndingEmail({ barbershopName, lastFreeDay, daysLeft, appOrigin }) {
    const ends = whenItEnds(daysLeft)
    const lastDay = formatDate(lastFreeDay)
    const billingUrl = `${appOrigin}/dashboard/settings?tab=billing`
    const subject = `Seu teste grátis do NAVAL ${ends}`
    const intro = `O teste grátis da ${barbershopName} ${ends}: o acesso vai até ${lastDay}, inclusive.`
    const points = [
        `Depois disso, o painel e a sua página de agendamento ficam bloqueados até você assinar.`,
        'Nada é cobrado automaticamente: o teste não pediu cartão e continua sem cobrança.',
        `Para continuar, assine um plano: mensal (${formatPrice(PLANS.monthly.price)} por mês), semestral (${formatPrice(PLANS.semiannual.price)} a cada 6 meses) ou anual (${formatPrice(PLANS.yearly.price)} por ano), no Pix ou no cartão, sem fidelidade.`,
        `Se assinar antes, a primeira cobrança fica para ${lastDay}, e você não perde nenhum dia de teste.`
    ]

    const text = [
        'Olá!',
        '',
        intro,
        '',
        ...points.map((point) => `- ${point}`),
        '',
        `Assinar agora: ${billingUrl}`,
        'Dúvidas? É só responder este e-mail.',
        '',
        'Você recebeu este e-mail porque cadastrou sua barbearia no NAVAL.'
    ].join('\n')

    const html = `<!doctype html>
<html lang="pt-BR"><body style="margin:0;padding:24px;background:#F6F3EE;font-family:Arial,Helvetica,sans-serif;color:#1B1916;font-size:16px;line-height:1.5">
<div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E2DBD0;border-radius:12px;padding:24px">
<p style="margin:0 0 16px;font-weight:bold;color:#94570F">NAVAL</p>
<p style="margin:0 0 12px">Olá!</p>
<p style="margin:0 0 16px">${escapeHtml(intro)}</p>
<ul style="margin:0 0 16px;padding-left:20px">
${points.map((point) => `<li style="margin:0 0 8px">${escapeHtml(point)}</li>`).join('\n')}
</ul>
<p style="margin:0 0 16px"><a href="${escapeHtml(billingUrl)}" style="display:inline-block;padding:10px 16px;background:#94570F;color:#FFFFFF;border-radius:8px;text-decoration:none">Assinar agora</a></p>
<p style="margin:0 0 16px">Dúvidas? É só responder este e-mail.</p>
<p style="margin:0;color:#675F55;font-size:13px">Você recebeu este e-mail porque cadastrou sua barbearia no NAVAL.</p>
</div></body></html>`

    return { subject, text, html }
}
