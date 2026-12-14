import api from './api.js'

export async function listScheduleBlocks(from, to) {
    return (await api.get('/schedule-blocks', { params: { from, to } })).data.blocks
}

export async function createScheduleBlock(payload) {
    return (await api.post('/schedule-blocks', payload)).data.block
}

export async function deleteScheduleBlock(id) {
    await api.delete(`/schedule-blocks/${encodeURIComponent(id)}`)
}
