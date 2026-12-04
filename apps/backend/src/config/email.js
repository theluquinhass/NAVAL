import 'dotenv/config'
import { getAppOrigin } from './billing.js'

export { getAppOrigin }

const DEFAULT_FROM = 'NAVAL <nao-responda@appnaval.com>'

/**
 * Resend settings for transactional e-mails sent by the API (new-booking
 * notices). null when RESEND_API_KEY is missing: e-mails are simply skipped.
 */
export function getEmailConfig() {
    const apiKey = (process.env.RESEND_API_KEY || '').trim()
    if (!apiKey) return null
    return { apiKey, from: (process.env.EMAIL_FROM || '').trim() || DEFAULT_FROM }
}
