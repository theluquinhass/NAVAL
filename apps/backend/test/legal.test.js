import { after, before, beforeEach, mock, test } from 'node:test'
import assert from 'node:assert/strict'

const inserted = []
let rows = []
let insertError = null

mock.module('../src/config/supabase.js', {
    namedExports: {
        createUserClient: () => ({
            from(table) {
                assert.equal(table, 'legal_acceptances')
                return {
                    select() { return this },
                    eq() { return this },
                    async in() { return { data: rows, error: null } },
                    async insert(row) {
                        inserted.push(row)
                        if (insertError) return { error: insertError }
                        rows = [...rows, { document: row.document, version: row.version }]
                        return { error: null }
                    }
                }
            }
        }),
        createPublicClient: () => ({}),
        supabase: {}
    }
})

let service
let validation
before(async () => {
    service = await import('../src/services/legalService.js')
    validation = await import('../src/validation/legalValidation.js')
})
after(() => mock.restoreAll())
beforeEach(() => {
    inserted.length = 0
    rows = []
    insertError = null
})

const VERSIONS = { terms: '2026-12-15', privacy: '2026-12-15' }

test('sem documento publicado, nada é exigido nem consultado', async () => {
    assert.deepEqual(service.requiredVersions({ terms: null, privacy: null }), {})
    assert.deepEqual(await service.getAcceptanceStatus('t', 'u', { terms: null, privacy: null }), { required: {}, pending: [] })
})

test('pendente até aceitar a versão atual; versão antiga não vale', async () => {
    rows = [{ document: 'terms', version: '2026-01-01' }, { document: 'privacy', version: '2026-12-15' }]
    const status = await service.getAcceptanceStatus('t', 'u', VERSIONS)
    assert.deepEqual(status.pending, ['terms'])
})

test('registra o aceite com IP e navegador, e repetir a mesma versão não falha', async () => {
    const status = await service.recordAcceptances('t', 'u', ['terms', 'privacy'], { ip: '203.0.113.7', userAgent: 'x'.repeat(400) }, VERSIONS)

    assert.deepEqual(status.pending, [])
    assert.equal(inserted.length, 2)
    assert.deepEqual({ ...inserted[0], user_agent: inserted[0].user_agent.length }, {
        user_id: 'u', document: 'terms', version: '2026-12-15', ip: '203.0.113.7', user_agent: 300
    })

    insertError = { code: '23505' }
    await service.recordAcceptances('t', 'u', ['terms'], {}, VERSIONS)

    insertError = { code: 'XX000' }
    await assert.rejects(service.recordAcceptances('t', 'u', ['terms'], {}, VERSIONS), { message: 'LEGAL_RECORD_FAILED' })
})

test('só aceita a versão exibida dos documentos publicados', () => {
    assert.deepEqual(validation.validateAcceptances({ acceptances: { terms: '2026-12-15' } }, VERSIONS), { documents: ['terms'] })
    assert.match(validation.validateAcceptances({}, VERSIONS).error, /Informe/)
    assert.match(validation.validateAcceptances({ acceptances: {} }, VERSIONS).error, /Informe/)
    assert.match(validation.validateAcceptances({ acceptances: { cookies: '1' } }, VERSIONS).error, /desconhecido/)
    assert.match(validation.validateAcceptances({ acceptances: { terms: '1' } }, { privacy: '1' }).error, /desconhecido/)
    const outdated = validation.validateAcceptances({ acceptances: { terms: '2026-01-01' } }, VERSIONS)
    assert.equal(outdated.code, 'LEGAL_VERSION_OUTDATED')
})
