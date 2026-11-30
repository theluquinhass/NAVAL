import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRateLimit } from '../src/middlewares/rateLimit.js'

function fakeResponse() {
    return {
        statusCode: null,
        body: null,
        headers: {},
        set(name, value) { this.headers[name] = value; return this },
        status(code) { this.statusCode = code; return this },
        json(body) { this.body = body; return this }
    }
}

function hit(limit, ip) {
    const res = fakeResponse()
    let passed = false
    limit({ ip }, res, () => { passed = true })
    return { passed, res }
}

test('lets requests through up to the limit and answers 429 with Retry-After after it', () => {
    let now = 1_000_000
    const limit = createRateLimit({ windowMs: 60_000, max: 3, now: () => now })

    for (let i = 0; i < 3; i += 1) assert.equal(hit(limit, '203.0.113.1').passed, true)
    const blocked = hit(limit, '203.0.113.1')

    assert.equal(blocked.passed, false)
    assert.equal(blocked.res.statusCode, 429)
    assert.deepEqual(blocked.res.body, { error: 'Muitas tentativas. Aguarde um pouco e tente novamente.', code: 'RATE_LIMITED' })
    assert.equal(blocked.res.headers['Retry-After'], '60')
})

test('counts each IP separately and resets after the window', () => {
    let now = 1_000_000
    const limit = createRateLimit({ windowMs: 60_000, max: 1, now: () => now })

    assert.equal(hit(limit, '203.0.113.1').passed, true)
    assert.equal(hit(limit, '203.0.113.1').passed, false)
    assert.equal(hit(limit, '203.0.113.2').passed, true)

    now += 60_000
    assert.equal(hit(limit, '203.0.113.1').passed, true)
})

test('memory stays bounded when many different IPs hit it', () => {
    let now = 1_000_000
    const limit = createRateLimit({ windowMs: 60_000, max: 5, maxKeys: 100, now: () => now })
    for (let i = 0; i < 1_000; i += 1) hit(limit, `10.0.${Math.floor(i / 250)}.${i % 250}`)
    assert.ok(limit.size() <= 100)
})
