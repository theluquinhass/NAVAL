import { createUserClient } from '../config/supabase.js'
import { getPushConfig } from '../config/push.js'
import { BOOKING_PUSH_URL } from './bookingPush.js'
import { sendPush } from './pushSender.js'
import { isSubscriptionRequiredError } from '../middlewares/requireSubscription.js'

// Owner-side push devices, always with the owner's JWT (RLS + the
// push_subscribe/push_unsubscribe functions of migration 202612110001).

export function getPushPublicKey() {
    return getPushConfig()?.publicKey ?? null
}

export async function savePushDevice(token, subscription, userAgent) {
    if (!getPushConfig()) throw new Error('PUSH_NOT_CONFIGURED')
    const { error } = await createUserClient(token).rpc('push_subscribe', {
        p_endpoint: subscription.endpoint,
        p_p256dh: subscription.p256dh,
        p_auth: subscription.auth,
        p_user_agent: typeof userAgent === 'string' ? userAgent.slice(0, 300) : null
    })
    if (error?.code === 'P0002') throw new Error('BARBERSHOP_NOT_FOUND', { cause: error })
    if (isSubscriptionRequiredError(error)) throw new Error('SUBSCRIPTION_REQUIRED', { cause: error })
    if (error) throw new Error('PUSH_SAVE_FAILED', { cause: error })
}

export async function removePushDevice(token, endpoint) {
    const { error } = await createUserClient(token).rpc('push_unsubscribe', { p_endpoint: endpoint })
    if (error) throw new Error('PUSH_SAVE_FAILED', { cause: error })
}

/** Sends a test notification to one of the caller's own devices. */
export async function sendTestPush(token, endpoint) {
    const config = getPushConfig()
    if (!config) throw new Error('PUSH_NOT_CONFIGURED')
    const { data, error } = await createUserClient(token)
        .from('push_subscriptions')
        .select('endpoint, p256dh, auth_secret')
        .eq('endpoint', endpoint)
        .maybeSingle()
    if (error) throw new Error('PUSH_READ_FAILED', { cause: error })
    if (!data) throw new Error('PUSH_DEVICE_NOT_FOUND')

    const outcome = await sendPush(config, { endpoint: data.endpoint, p256dh: data.p256dh, auth: data.auth_secret }, {
        title: 'Notificações ativadas',
        body: 'Pronto: você vai receber aqui os agendamentos novos do seu link.',
        url: BOOKING_PUSH_URL,
        tag: 'naval-test'
    })
    if (outcome === 'gone') {
        await removePushDevice(token, endpoint)
        throw new Error('PUSH_DEVICE_GONE')
    }
}
