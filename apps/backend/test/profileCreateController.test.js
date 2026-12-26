import { after, mock, test } from 'node:test'
import assert from 'node:assert/strict'

let createError = null
const clearedCaches = []

mock.module('../src/services/billingAccessService.js', {
    namedExports: { clearBillingAccessCache: (userId) => clearedCaches.push(userId) }
})

mock.module('../src/services/barbershopService.js', {
    defaultExport: async (payload) => {
        if (createError) throw createError
        return { id: 'shop-1', ...payload }
    },
    namedExports: { updateProfileForUser: async () => ({}) }
})
mock.module('../src/config/supabase.js', {
    namedExports: { supabase: {}, createPublicClient: () => ({}), createUserClient: () => ({}) }
})

after(() => mock.restoreAll())

const { createProfile } = await import('../src/controllers/barbershopController.js')

function fakeResponse() {
    return {
        statusCode: null,
        body: null,
        status(code) { this.statusCode = code; return this },
        json(body) { this.body = body; return this }
    }
}

const BODY = { barberName: 'Rafael', name: 'Barbearia do Zé', phone: '(85) 99999-0000', slug: 'barbearia-do-ze' }

test('creating a profile with a slug already in use answers 409 instead of 500', async () => {
    createError = new Error('PROFILE_CREATE_FAILED', { cause: { code: '23505' } })
    const res = fakeResponse()
    const originalError = console.error
    console.error = () => {}
    try {
        await createProfile({ body: BODY, user: { id: 'user-1' }, accessToken: 'token-1' }, res)
    } finally {
        console.error = originalError
    }

    assert.equal(res.statusCode, 409)
    assert.deepEqual(res.body, { error: 'Este endereço de perfil já está em uso.', code: 'PROFILE_SLUG_CONFLICT' })
})

test('creating a second profile for the same owner answers PROFILE_ALREADY_EXISTS, not a slug conflict', async () => {
    createError = new Error('PROFILE_CREATE_FAILED', {
        cause: {
            code: '23505',
            message: 'duplicate key value violates unique constraint "barbershops_user_id_key"',
            details: 'Key (user_id)=(user-1) already exists.'
        }
    })
    const res = fakeResponse()
    await createProfile({ body: BODY, user: { id: 'user-1' }, accessToken: 'token-1' }, res)

    assert.equal(res.statusCode, 409)
    assert.deepEqual(res.body, {
        error: 'Sua barbearia já está cadastrada. Abra o painel para continuar.',
        code: 'PROFILE_ALREADY_EXISTS'
    })
})

test('a slug taken by another shop still answers PROFILE_SLUG_CONFLICT', async () => {
    createError = new Error('PROFILE_CREATE_FAILED', {
        cause: {
            code: '23505',
            message: 'duplicate key value violates unique constraint "barbershops_slug_key"',
            details: 'Key (slug)=(barbearia-do-ze) already exists.'
        }
    })
    const res = fakeResponse()
    await createProfile({ body: BODY, user: { id: 'user-1' }, accessToken: 'token-1' }, res)

    assert.equal(res.statusCode, 409)
    assert.equal(res.body.code, 'PROFILE_SLUG_CONFLICT')
})

test('creating a profile still answers 201 on success', async () => {
    createError = null
    const res = fakeResponse()
    await createProfile({ body: BODY, user: { id: 'user-1' }, accessToken: 'token-1' }, res)
    assert.equal(res.statusCode, 201)
})

test('creating a profile clears the cached billing access, so the new trial shows at once', async () => {
    createError = null
    clearedCaches.length = 0
    const res = fakeResponse()
    await createProfile({ body: BODY, user: { id: 'user-1' }, accessToken: 'token-1' }, res)

    assert.equal(res.statusCode, 201)
    assert.deepEqual(clearedCaches, ['user-1'])
})
