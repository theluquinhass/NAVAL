import { createUserClient } from '../config/supabase.js'
import { clearBillingAccessCache } from './billingAccessService.js'
import { clearProfileCache } from './barbershopService.js'
import { stopBillingForAccountDeletion } from './billingService.js'

/**
 * Everything the owner's barbershop holds (LGPD, art. 18, V). Available even
 * without an active subscription, so a blocked or leaving owner can take it.
 */
export async function exportAccount(token) {
    const { data, error } = await createUserClient(token).rpc('account_export')
    if (error) throw new Error('ACCOUNT_EXPORT_FAILED', { cause: error })
    return data
}

/**
 * Deletes the owner's account and all barbershop data (LGPD, art. 18, VI, and
 * art. 16). Future charges are stopped in Asaas first; if that fails nothing
 * is deleted, so the owner can try again.
 */
export async function deleteAccount(token, userId) {
    await stopBillingForAccountDeletion(token)
    const { error } = await createUserClient(token).rpc('account_delete')
    if (error) throw new Error('ACCOUNT_DELETE_FAILED', { cause: error })
    clearBillingAccessCache(userId)
    clearProfileCache()
}
