// Minimal Resend client (https://resend.com/docs/api-reference/emails/send-email).
const RESEND_URL = 'https://api.resend.com/emails'
const REQUEST_TIMEOUT_MS = 10_000

/**
 * @param {{ apiKey: string, from: string }} config
 * @param {{ to: string, subject: string, html: string, text: string, idempotencyKey?: string }} message
 *   idempotencyKey: Resend sends at most one e-mail per key within 24 hours.
 */
export async function sendEmail(config, message, fetchImpl = fetch) {
    const headers = {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'NAVAL',
        ...(message.idempotencyKey ? { 'Idempotency-Key': message.idempotencyKey } : {})
    }
    let response
    try {
        response = await fetchImpl(RESEND_URL, {
            method: 'POST',
            headers,
            body: JSON.stringify({ from: config.from, to: [message.to], subject: message.subject, html: message.html, text: message.text }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        })
    } catch (cause) {
        throw new Error('RESEND_UNAVAILABLE', { cause })
    }
    const data = await response.json().catch(() => null)
    if (!response.ok) {
        throw new Error('RESEND_REQUEST_FAILED', { cause: { status: response.status, message: data?.message ?? '' } })
    }
    return data
}
