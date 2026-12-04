import 'dotenv/config'

// Outgoing e-mail through any SMTP provider. Secrets live only in apps/backend/.env.
export function getEmailConfig(env = process.env) {
    const port = Number(env.SMTP_PORT) || 587
    return {
        host: (env.SMTP_HOST || '').trim(),
        port,
        // 465 is implicit TLS; 587 upgrades with STARTTLS.
        secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : port === 465,
        user: env.SMTP_USER || '',
        pass: env.SMTP_PASS || '',
        from: (env.EMAIL_FROM || '').trim(),
        replyTo: (env.EMAIL_REPLY_TO || '').trim() || null
    }
}

export function isEmailConfigured(config = getEmailConfig()) {
    return Boolean(config.host && config.from)
}
