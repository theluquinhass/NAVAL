import { after, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const ID = '8d8c9f3a-59f0-4d8c-9f0a-112233445566'
let deleteResult

const supabase = {
    from(table) {
        if (table === 'barbershops') {
            return {
                select() { return this },
                eq() { return this },
                maybeSingle: async () => ({ data: { id: 'shop-1' }, error: null })
            }
        }
        return {
            delete() { return this },
            eq() { return this },
            select() { return this },
            maybeSingle: async () => deleteResult
        }
    }
}

mock.module('../src/config/supabase.js', {
    namedExports: { supabase: {}, createPublicClient: () => ({}), createUserClient: () => supabase }
})

after(() => mock.restoreAll())

const { deleteService } = await import('../src/services/serviceService.js')

test('a service still referenced by appointments is reported as in use, keeping the database cause', async () => {
    const fk = { code: '23503', message: 'violates foreign key constraint "appointments_service_id_fkey"' }
    deleteResult = { data: null, error: fk }

    await assert.rejects(
        deleteService(ID, 'token-1', 'user-1'),
        (error) => error.message === 'SERVICE_IN_USE' && error.cause === fk
    )
})

test('other delete failures keep the generic code and the cause', async () => {
    const other = { code: '57014', message: 'canceling statement due to statement timeout' }
    deleteResult = { data: null, error: other }

    await assert.rejects(
        deleteService(ID, 'token-1', 'user-1'),
        (error) => error.message === 'SERVICE_DELETE_FAILED' && error.cause === other
    )
})
