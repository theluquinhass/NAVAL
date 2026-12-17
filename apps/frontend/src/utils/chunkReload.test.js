import { describe, expect, it, vi } from 'vitest'
import { CHUNK_RELOAD_KEY, isChunkLoadError, reloadOnceForChunkError } from './chunkReload.js'

function memoryStorage(initial = {}) {
    const values = { ...initial }
    return {
        getItem: (key) => values[key] ?? null,
        setItem: (key, value) => { values[key] = value },
        values
    }
}

describe('isChunkLoadError', () => {
    it('reconhece chunks antigos depois de um deploy (Chrome, Safari, Firefox, webpack)', () => {
        expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://app/assets/Finance-abc.js'))).toBe(true)
        expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
        expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true)
        expect(isChunkLoadError(Object.assign(new Error('x'), { name: 'ChunkLoadError' }))).toBe(true)
        expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/Agenda-abc.css'))).toBe(true)
    })

    it('ignora erros comuns de renderização', () => {
        expect(isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false)
        expect(isChunkLoadError(null)).toBe(false)
    })
})

describe('reloadOnceForChunkError', () => {
    const chunkError = new TypeError('Failed to fetch dynamically imported module')

    it('recarrega uma vez e registra o horário', () => {
        const storage = memoryStorage()
        const reload = vi.fn()
        expect(reloadOnceForChunkError(chunkError, { storage, now: 1_000_000, reload })).toBe(true)
        expect(reload).toHaveBeenCalledTimes(1)
        expect(storage.values[CHUNK_RELOAD_KEY]).toBe('1000000')
    })

    it('não entra em loop: uma nova falha logo depois do reload não recarrega de novo', () => {
        const storage = memoryStorage({ [CHUNK_RELOAD_KEY]: '1000000' })
        const reload = vi.fn()
        expect(reloadOnceForChunkError(chunkError, { storage, now: 1_005_000, reload })).toBe(false)
        expect(reload).not.toHaveBeenCalled()
    })

    it('volta a recarregar num deploy futuro', () => {
        const storage = memoryStorage({ [CHUNK_RELOAD_KEY]: '1000000' })
        const reload = vi.fn()
        expect(reloadOnceForChunkError(chunkError, { storage, now: 1_000_000 + 3_600_000, reload })).toBe(true)
    })

    it('sem sessionStorage disponível não recarrega (evita loop)', () => {
        const storage = {
            getItem: () => { throw new Error('SecurityError') },
            setItem: () => { throw new Error('SecurityError') }
        }
        const reload = vi.fn()
        expect(reloadOnceForChunkError(chunkError, { storage, now: 1, reload })).toBe(false)
        expect(reload).not.toHaveBeenCalled()
    })

    it('não recarrega para erros que não são de chunk', () => {
        const reload = vi.fn()
        expect(reloadOnceForChunkError(new Error('boom'), { storage: memoryStorage(), reload })).toBe(false)
        expect(reload).not.toHaveBeenCalled()
    })
})
