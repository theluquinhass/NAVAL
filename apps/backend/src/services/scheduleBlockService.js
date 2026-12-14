import { createUserClient } from '../config/supabase.js'
import { getBarbershopIdForAuthenticatedUser } from './barbershopService.js'

const BLOCKS_TABLE = 'schedule_blocks'
const BLOCK_COLUMNS = 'id, starts_at, ends_at, reason'
const MAX_BLOCKS_PER_LIST = 500

async function getContext(token, userId) {
    const supabase = createUserClient(token)
    const profileId = await getBarbershopIdForAuthenticatedUser(supabase, userId)
    return { supabase, profileId }
}

/** Blocks that overlap [from, to). */
export async function listScheduleBlocks(token, userId, from, to) {
    const { supabase, profileId } = await getContext(token, userId)
    const { data, error } = await supabase
        .from(BLOCKS_TABLE)
        .select(BLOCK_COLUMNS)
        .eq('profile_id', profileId)
        .lt('starts_at', to)
        .gt('ends_at', from)
        .order('starts_at')
        .limit(MAX_BLOCKS_PER_LIST)
    if (error) throw new Error('SCHEDULE_BLOCKS_READ_FAILED', { cause: error })
    return data ?? []
}

export async function createScheduleBlock(token, userId, payload) {
    const { supabase, profileId } = await getContext(token, userId)
    const { data, error } = await supabase
        .from(BLOCKS_TABLE)
        .insert({ profile_id: profileId, starts_at: payload.startsAt, ends_at: payload.endsAt, reason: payload.reason })
        .select(BLOCK_COLUMNS)
        .single()
    // PT409: a confirmed appointment is inside the interval (migration 202612140001).
    if (error?.code === 'PT409') throw new Error('BLOCK_CONFLICT', { cause: error })
    if (error) throw new Error('SCHEDULE_BLOCK_CREATE_FAILED', { cause: error })
    return data
}

export async function deleteScheduleBlock(token, userId, blockId) {
    const { supabase, profileId } = await getContext(token, userId)
    const { data, error } = await supabase
        .from(BLOCKS_TABLE)
        .delete()
        .eq('id', blockId)
        .eq('profile_id', profileId)
        .select('id')
    if (error) throw new Error('SCHEDULE_BLOCK_DELETE_FAILED', { cause: error })
    if (!data?.length) throw new Error('BLOCK_NOT_FOUND')
}
