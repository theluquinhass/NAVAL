import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createNotificationThrottle } from '../src/services/notificationThrottle.js'

function clock(start = 1_000_000) {
    let current = start
    return { now: () => current, advance: (ms) => { current += ms } }
}

test('libera até o máximo por janela e bloqueia o excesso', () => {
    const time = clock()
    const throttle = createNotificationThrottle({ windowMs: 60_000, max: 3, now: time.now })

    assert.deepEqual([1, 2, 3, 4, 5].map(() => throttle.allow('shop-1')), [true, true, true, false, false])
})

test('cada barbearia tem a sua própria cota', () => {
    const time = clock()
    const throttle = createNotificationThrottle({ windowMs: 60_000, max: 1, now: time.now })

    assert.equal(throttle.allow('shop-1'), true)
    assert.equal(throttle.allow('shop-1'), false)
    assert.equal(throttle.allow('shop-2'), true)
})

test('a cota volta quando a janela termina', () => {
    const time = clock()
    const throttle = createNotificationThrottle({ windowMs: 60_000, max: 1, now: time.now })

    assert.equal(throttle.allow('shop-1'), true)
    assert.equal(throttle.allow('shop-1'), false)
    time.advance(60_001)
    assert.equal(throttle.allow('shop-1'), true)
})

test('bloqueios não prolongam a janela (o atacante não mantém a vítima sem avisos)', () => {
    const time = clock()
    const throttle = createNotificationThrottle({ windowMs: 60_000, max: 1, now: time.now })

    assert.equal(throttle.allow('shop-1'), true)
    time.advance(59_000)
    assert.equal(throttle.allow('shop-1'), false)
    time.advance(2_000)
    assert.equal(throttle.allow('shop-1'), true)
})

test('a memória é limitada: descarta as barbearias mais antigas', () => {
    const time = clock()
    const throttle = createNotificationThrottle({ windowMs: 60_000, max: 1, maxKeys: 2, now: time.now })

    throttle.allow('a')
    throttle.allow('b')
    throttle.allow('c')

    assert.equal(throttle.size(), 2)
})

test('reset limpa todas as cotas', () => {
    const throttle = createNotificationThrottle({ windowMs: 60_000, max: 1 })

    throttle.allow('shop-1')
    throttle.reset()

    assert.equal(throttle.allow('shop-1'), true)
})
