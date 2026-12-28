import { after, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const LINK_ID = '99999999-0000-4000-8000-000000000001'
const LINK = { id: LINK_ID, code: 'joao-7k2m', name: 'João', active: true, created_at: '2026-12-28T13:00:00.000Z' }

let calls = []
let results = []
let role = 'admin'

// Each database call takes the next queued result.
function next() {
    return results.shift() ?? { data: null, error: null }
}

function query() {
    const builder = {
        select: () => builder,
        insert: (row) => { calls.push(['insert', row]); return builder },
        update: (patch) => { calls.push(['update', patch]); return builder },
        eq: (column, value) => { calls.push(['eq', column, value]); return builder },
        single: async () => next(),
        maybeSingle: async () => next()
    }
    return builder
}

mock.module('../src/config/supabaseAdmin.js', {
    namedExports: {
        getAdminClient: () => ({
            from: (table) => { calls.push(['from', table]); return query() },
            rpc: async (name, args) => { calls.push(['rpc', name, args]); return next() }
        })
    }
})
mock.module('../src/config/supabase.js', {
    namedExports: {
        supabase: { auth: { getUser: async () => ({ data: { user: { id: 'user-1', email: 'a@b.test', app_metadata: { role } } }, error: null }) } },
        createUserClient: () => ({}),
        createPublicClient: () => ({})
    }
})

const { referralCode } = await import('../src/services/referralStore.js')
const { default: app } = await import('../src/app.js')
const server = app.listen(0, '127.0.0.1')
await new Promise((resolve) => server.once('listening', resolve))
after(() => { server.close(); mock.restoreAll() })

beforeEach(() => {
    calls = []
    results = []
    role = 'admin'
    mock.method(console, 'error', () => {})
})

async function request(method, path, body) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/admin/referrals${path}`, {
        method,
        headers: { authorization: 'Bearer token', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
    })
    return { status: response.status, body: await response.json() }
}

test('o código é um texto simples do nome com um final aleatório', () => {
    assert.match(referralCode('João da Distribuidora'), /^joao-da-distribuidora-[a-z2-9]{4}$/)
    assert.match(referralCode('💈💈'), /^link-[a-z2-9]{4}$/)
    // Same limits as the check of referral_links.code.
    assert.match(referralCode('a'.repeat(80)), /^[a-z0-9][a-z0-9-]{2,39}$/)
})

test('quem não é admin recebe 403 e nada é lido', async () => {
    role = undefined
    assert.equal((await request('GET', '')).status, 403)
    assert.equal((await request('POST', '', { name: 'João' })).status, 403)
    assert.deepEqual(calls, [])
})

test('lista os links com os totais', async () => {
    const links = [{ ...LINK, signups: 2, paid_total: '70.00' }]
    results = [{ data: links, error: null }]
    assert.deepEqual(await request('GET', ''), { status: 200, body: { links } })
    assert.equal(calls[0][1], 'referral_links_summary')
})

test('cria o link e gera outro código quando o primeiro já existe', async () => {
    results = [{ data: null, error: { code: '23505' } }, { data: LINK, error: null }]
    assert.deepEqual(await request('POST', '', { name: '  João ' }), { status: 201, body: { link: LINK } })
    const inserts = calls.filter(([name]) => name === 'insert')
    assert.equal(inserts.length, 2)
    assert.equal(inserts[0][1].name, 'João')
})

test('recusa nome vazio, longo demais ou campos extras', async () => {
    for (const body of [{}, { name: ' ' }, { name: 'a'.repeat(81) }, { name: 'João', code: 'meu' }]) {
        const response = await request('POST', '', body)
        assert.equal(response.status, 400)
        assert.equal(response.body.code, 'VALIDATION_ERROR')
    }
    assert.deepEqual(calls, [])
})

test('detalhe devolve o link e quem se cadastrou por ele', async () => {
    const signups = [{ id: 's1', name: 'Barbearia A', stage: 'paying', paid_total: '35.00' }]
    results = [{ data: LINK, error: null }, { data: signups, error: null }]
    assert.deepEqual(await request('GET', `/${LINK_ID}`), { status: 200, body: { link: LINK, signups } })
    assert.deepEqual(calls.at(-1), ['rpc', 'referral_link_signups', { p_link_id: LINK_ID }])
})

test('ativa e desativa; exige booleano, id válido e link existente', async () => {
    results = [{ data: { ...LINK, active: false }, error: null }]
    const off = await request('PATCH', `/${LINK_ID}`, { active: false })
    assert.equal(off.body.link.active, false)
    assert.deepEqual(calls.find(([name]) => name === 'update'), ['update', { active: false }])

    assert.equal((await request('PATCH', `/${LINK_ID}`, { active: 'não' })).status, 400)
    assert.equal((await request('PATCH', '/abc', { active: true })).body.code, 'INVALID_ID')
    assert.equal((await request('GET', '/abc')).body.code, 'INVALID_ID')
    assert.equal((await request('PATCH', `/${LINK_ID}`, { active: true })).body.code, 'REFERRAL_NOT_FOUND')
    assert.equal((await request('GET', `/${LINK_ID}`)).status, 404)
})

test('falha do banco vira 500 sem vazar detalhes', async () => {
    const error = { code: 'XX000', message: 'detalhe interno' }
    for (const [method, path, body, code] of [
        ['GET', '', undefined, 'ADMIN_READ_FAILED'],
        ['GET', `/${LINK_ID}`, undefined, 'ADMIN_READ_FAILED'],
        ['POST', '', { name: 'João' }, 'ADMIN_WRITE_FAILED'],
        ['PATCH', `/${LINK_ID}`, { active: true }, 'ADMIN_WRITE_FAILED']
    ]) {
        results = [{ data: null, error }]
        const response = await request(method, path, body)
        assert.equal(response.status, 500)
        assert.equal(response.body.code, code)
        assert.doesNotMatch(response.body.error, /interno/)
    }
})
