// web-push 4 is ESM with named exports only (no default export).
import * as webpush from 'web-push'
import { isAllowedPushEndpoint } from '../config/push.js'

const TIME_TO_LIVE_SECONDS = 6 * 60 * 60
// web-push has no default timeout: a silent push service would hang the request.
const REQUEST_TIMEOUT_MS = 10_000

/**
 * Sends one encrypted push message (the push service cannot read it).
 * @param {{ publicKey: string, privateKey: string, subject: string }} config
 * @param {{ endpoint: string, p256dh: string, auth: string }} device
 * @param {{ title: string, body: string, url: string, tag?: string }} message
 * @returns {Promise<'sent'|'gone'>} 'gone': the device unsubscribed (404/410), remove it
 */
export async function sendPush(config, device, message, client = webpush) {
    if (!isAllowedPushEndpoint(device.endpoint)) return 'gone'
    try {
        await client.sendNotification(
            { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
            JSON.stringify(message),
            {
                vapidDetails: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
                TTL: TIME_TO_LIVE_SECONDS,
                urgency: 'high',
                timeout: REQUEST_TIMEOUT_MS
            }
        )
        return 'sent'
    } catch (error) {
        if (error?.statusCode === 404 || error?.statusCode === 410) return 'gone'
        throw new Error('PUSH_SEND_FAILED', { cause: { status: error?.statusCode ?? null, message: error?.body ?? error?.message ?? '' } })
    }
}
