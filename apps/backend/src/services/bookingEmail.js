// "New booking" e-mail to the barbershop owner (same look as the Supabase Auth
// templates in supabase/email-templates). Dates use the business time zone.
const TIME_ZONE = 'America/Fortaleza'
const PAPER = '#F4EFE6'
const INK = '#1A1815'
const GOLD = '#E0AC4E'
const BRONZE = '#94570F'
const TEXT = '#3D3830'
const MUTED = '#7A7266'
const SERIF = "Georgia, 'Times New Roman', serif"
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

function part(date, options) {
    return new Intl.DateTimeFormat('pt-BR', { timeZone: TIME_ZONE, ...options }).format(date)
}

function formatPhone(phone) {
    const digits = String(phone ?? '').replace(/\D/g, '').replace(/^0+/, '').replace(/^55(?=\d{10,11}$)/, '')
    if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
    if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
    return String(phone ?? '')
}

function row(label, value) {
    return `<tr><td style="padding:8px 0;font-family:${SANS};font-size:13px;color:${MUTED};width:110px;vertical-align:top;">${label}</td>`
        + `<td style="padding:8px 0;font-family:${SANS};font-size:15px;color:${INK};font-weight:bold;">${value}</td></tr>`
}

/**
 * @param {{ barbershopName: string, customerName: string, customerPhone: string,
 *   serviceName: string, startsAt: string, appOrigin: string }} booking
 * @returns {{ subject: string, html: string, text: string }}
 */
export function buildBookingEmail({ barbershopName, customerName, customerPhone, serviceName, startsAt, appOrigin }) {
    const date = new Date(startsAt)
    const dayMonth = part(date, { day: '2-digit', month: '2-digit' })
    const time = part(date, { hour: '2-digit', minute: '2-digit' })
    const longDay = `${part(date, { weekday: 'long' })}, ${dayMonth}`
    const plainCustomer = String(customerName ?? '').replace(/[<>]/g, '')
    const subject = `Novo agendamento: ${plainCustomer} · ${part(date, { weekday: 'short' })}, ${dayMonth} às ${time}`
    const agendaUrl = `${appOrigin}/dashboard/agenda`
    const phone = formatPhone(customerPhone)

    const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background-color:${PAPER};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(`${customerName} agendou ${serviceName} para ${longDay} às ${time}.`)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${PAPER};"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td style="background-color:${INK};border-radius:16px 16px 0 0;padding:24px 32px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="40" height="40" align="center" valign="middle" style="background-color:${GOLD};border-radius:9px;font-family:${SERIF};font-size:22px;font-weight:bold;color:${INK};">N</td>
<td style="padding-left:12px;font-family:${SERIF};font-size:18px;font-weight:bold;letter-spacing:4px;color:#F6F3EE;">NAVAL</td>
</tr></table></td></tr>
<tr><td height="4" style="background-color:${GOLD};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="background-color:#FFFFFF;border-radius:0 0 16px 16px;padding:32px;">
<p style="margin:0 0 8px 0;font-family:${SANS};font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:${BRONZE};">Novo agendamento</p>
<h1 style="margin:0 0 20px 0;font-family:${SERIF};font-size:26px;line-height:32px;color:${INK};">${escapeHtml(customerName)} agendou pelo seu link</h1>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #E6DED1;border-bottom:1px solid #E6DED1;margin:0 0 24px 0;">
${row('Serviço', escapeHtml(serviceName))}
${row('Quando', `${escapeHtml(longDay)} às ${escapeHtml(time)}`)}
${row('Cliente', escapeHtml(customerName))}
${row('WhatsApp', escapeHtml(phone))}
</table>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${GOLD}" style="border-radius:10px;">
<a href="${escapeHtml(agendaUrl)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${SANS};font-size:15px;font-weight:bold;color:${INK};text-decoration:none;border-radius:10px;">Ver na agenda &rarr;</a>
</td></tr></table>
<p style="margin:24px 0 0 0;font-family:${SANS};font-size:12px;line-height:18px;color:${MUTED};">Aviso automático da ${escapeHtml(barbershopName)} no NAVAL. Para não receber estes e-mails, desligue em Configurações › Notificações.</p>
</td></tr></table></td></tr></table></body></html>
`

    const text = [
        `Novo agendamento na ${barbershopName}`,
        '',
        `Serviço: ${serviceName}`,
        `Quando: ${longDay} às ${time}`,
        `Cliente: ${customerName}`,
        `WhatsApp: ${phone}`,
        '',
        `Ver na agenda: ${agendaUrl}`,
        '',
        'Para não receber estes e-mails, desligue em Configurações › Notificações.'
    ].join('\n')

    return { subject, html, text }
}
