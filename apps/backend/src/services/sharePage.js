// Minimal HTML for link-preview bots (WhatsApp, Facebook, Telegram...). They
// do not run JavaScript, so the barbershop name has to be in the server HTML.
// nginx routes only those bots here (see apps/frontend/nginx.conf).

const GENERIC_TITLE = 'NAVAL — Gestão e agendamento online para barbearias'
const GENERIC_DESCRIPTION = 'Agendamento online, clientes, serviços e financeiro da sua barbearia em um só painel.'

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

function page({ title, ogTitle, description, url, appOrigin, imageUrl = `${appOrigin}/og-image.png` }) {
    const t = escapeHtml(title)
    const og = escapeHtml(ogTitle)
    const d = escapeHtml(description)
    const u = escapeHtml(url)
    return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>${t}</title>
<meta name="description" content="${d}">
<link rel="canonical" href="${u}">
<meta property="og:type" content="website">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="NAVAL">
<meta property="og:title" content="${og}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${u}">
<meta property="og:image" content="${escapeHtml(imageUrl)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
</head>
<body><a href="${u}">${og}</a></body>
</html>
`
}

/**
 * Preview of a barbershop's booking link (/book/:slug). The owner's cover photo
 * has the same 1200x630 size as the NAVAL image (checked on upload).
 */
export function bookingSharePage({ name, slug, coverPath, appOrigin }) {
    return page({
        title: `Agende na ${name} · NAVAL`,
        ogTitle: `Agende na ${name}`,
        description: `Escolha o serviço e o horário e agende online na ${name}, 24 horas por dia.`,
        url: `${appOrigin}/book/${encodeURIComponent(slug)}`,
        appOrigin,
        // The API is under /api on the public site (nginx).
        ...(coverPath ? { imageUrl: `${appOrigin}/api${coverPath}` } : {})
    })
}

/** Preview used when the barbershop is unknown or could not be read. */
export function genericSharePage(appOrigin) {
    return page({ title: GENERIC_TITLE, ogTitle: GENERIC_TITLE, description: GENERIC_DESCRIPTION, url: `${appOrigin}/`, appOrigin })
}
