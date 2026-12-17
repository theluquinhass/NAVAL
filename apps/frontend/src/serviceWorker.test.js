// @vitest-environment node
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8')

function loadWorker(fetchMock) {
    const handlers = {}
    const cache = { add: vi.fn(async () => {}) }
    const self = {
        addEventListener: (type, handler) => { handlers[type] = handler },
        skipWaiting: vi.fn(),
        clients: { claim: vi.fn(async () => {}) },
        registration: {},
        caches: { open: vi.fn(async () => cache), keys: async () => ['naval-offline-0', 'outro'], delete: vi.fn(async () => true), match: async () => 'offline' }
    }
    class FakeRequest { constructor(url) { this.url = url } }
    runInNewContext(read('sw.js'), { self, fetch: fetchMock, Request: FakeRequest, Response: { error: () => 'erro' }, URL })
    return { handlers, self, cache }
}

async function navigate(handlers, mode = 'navigate') {
    let answer
    handlers.fetch({ request: { mode }, preloadResponse: Promise.resolve(undefined), respondWith: (value) => { answer = value } })
    return answer
}

describe('service worker', () => {
    it('sem internet abre a página "Sem internet"', async () => {
        const { handlers } = loadWorker(async () => { throw new TypeError('offline') })
        expect(await navigate(handlers)).toBe('offline')
    })

    it('com internet usa sempre a rede e não toca nas chamadas da API', async () => {
        const fetchMock = vi.fn(async () => 'rede')
        const { handlers } = loadWorker(fetchMock)
        expect(await navigate(handlers)).toBe('rede')
        expect(await navigate(handlers, 'cors')).toBeUndefined()
        expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('guarda só a página offline e apaga as versões antigas dela', async () => {
        const { handlers, self, cache } = loadWorker()
        const pending = []
        handlers.install({ waitUntil: (promise) => pending.push(promise) })
        handlers.activate({ waitUntil: (promise) => pending.push(promise) })
        await Promise.all(pending)
        expect(cache.add.mock.calls.map(([request]) => request.url)).toEqual(['/offline.html'])
        expect(self.caches.delete.mock.calls).toEqual([['naval-offline-0']])
    })

    it('a página offline funciona sozinha, sem script nem arquivo externo', () => {
        expect(read('offline.html')).not.toMatch(/<script|src=|<link/)
    })
})
