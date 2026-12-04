import nodemailer from 'nodemailer'
import { getEmailConfig, isEmailConfigured } from '../config/email.js'

const SEND_TIMEOUT_MS = 15_000
let transport = null

function getTransport(config) {
    if (!transport) {
        transport = nodemailer.createTransport({
            host: config.host,
            port: config.port,
            secure: config.secure,
            auth: config.user ? { user: config.user, pass: config.pass } : undefined,
            connectionTimeout: SEND_TIMEOUT_MS,
            greetingTimeout: SEND_TIMEOUT_MS,
            socketTimeout: SEND_TIMEOUT_MS
        })
    }
    return transport
}

/**
 * Sends one e-mail. Throws EMAIL_NOT_CONFIGURED when SMTP is not set up and
 * EMAIL_SEND_FAILED when the provider refuses it.
 * @param {{ to: string, subject: string, text: string, html: string }} message
 */
export async function sendEmail(message, config = getEmailConfig()) {
    if (!isEmailConfigured(config)) throw new Error('EMAIL_NOT_CONFIGURED')
    try {
        await getTransport(config).sendMail({
            from: config.from,
            replyTo: config.replyTo ?? undefined,
            ...message
        })
    } catch (cause) {
        throw new Error('EMAIL_SEND_FAILED', { cause })
    }
}
