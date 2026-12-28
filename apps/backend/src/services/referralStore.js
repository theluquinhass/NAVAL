import { randomInt } from 'node:crypto'
import { getAdminClient } from '../config/supabaseAdmin.js'

// Fourth documented exception in AGENTS.md allowed to use the service_role
// client: the admin's referral links. Writes only referral_links; sign-ups are
// attributed by a database trigger and payments by the Asaas webhook.
const LINKS = 'referral_links'
const LINK_COLUMNS = 'id, code, name, active, created_at'
const UNIQUE_VIOLATION = '23505'
const CODE_ATTEMPTS = 5
const MAX_CODE_NAME = 24
const SUFFIX_LENGTH = 4
// Without 0/o and 1/l/i, which are easy to mistype.
const SUFFIX_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'

/** 'João da distribuidora' -> 'joao-da-distribuidora-7k2m' */
export function referralCode(name) {
    const base = name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, MAX_CODE_NAME)
        .replace(/^-+|-+$/g, '')
    const suffix = Array.from({ length: SUFFIX_LENGTH }, () => SUFFIX_ALPHABET[randomInt(SUFFIX_ALPHABET.length)]).join('')
    return `${base || 'link'}-${suffix}`
}

async function callRpc(name, args) {
    const { data, error } = await getAdminClient().rpc(name, args)
    if (error) throw new Error('REFERRAL_READ_FAILED', { cause: error })
    return data ?? []
}

/** Every link with its totals (sign-ups by stage and amount paid), newest first. */
export function listReferralLinks() {
    return callRpc('referral_links_summary')
}

export async function createReferralLink(name) {
    for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
        const { data, error } = await getAdminClient()
            .from(LINKS)
            .insert({ name, code: referralCode(name) })
            .select(LINK_COLUMNS)
            .single()
        if (!error) return data
        if (error.code !== UNIQUE_VIOLATION) throw new Error('REFERRAL_WRITE_FAILED', { cause: error })
    }
    throw new Error('REFERRAL_WRITE_FAILED', { cause: { message: 'no free code' } })
}

/** The link and the barbershops that signed up through it, or null. */
export async function getReferralLink(id) {
    const { data, error } = await getAdminClient().from(LINKS).select(LINK_COLUMNS).eq('id', id).maybeSingle()
    if (error) throw new Error('REFERRAL_READ_FAILED', { cause: error })
    if (!data) return null
    return { link: data, signups: await callRpc('referral_link_signups', { p_link_id: id }) }
}

/** Turns a link on or off (links are never deleted). Null when it does not exist. */
export async function setReferralLinkActive(id, active) {
    const { data, error } = await getAdminClient()
        .from(LINKS)
        .update({ active })
        .eq('id', id)
        .select(LINK_COLUMNS)
        .maybeSingle()
    if (error) throw new Error('REFERRAL_WRITE_FAILED', { cause: error })
    return data
}
