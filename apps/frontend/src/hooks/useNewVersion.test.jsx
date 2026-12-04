// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VERSION_CHECK_INTERVAL_MS, useNewVersion } from './useNewVersion.js'

function Probe({ current }) {
    const available = useNewVersion(current)
    return <p>{available ? 'nova versão' : 'atual'}</p>
}

function serve(version) {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version }) })
}

async function wait(ms) {
    await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    delete globalThis.fetch
})

describe('aviso de nova versão', () => {
    it('avisa quando o servidor publica outra versão e consulta sem cache', async () => {
        serve('v1')
        render(<Probe current="v1" />)
        await wait(VERSION_CHECK_INTERVAL_MS)
        expect(screen.getByText('atual')).toBeTruthy()

        serve('v2')
        await wait(VERSION_CHECK_INTERVAL_MS)
        expect(screen.getByText('nova versão')).toBeTruthy()
        const [url, options] = globalThis.fetch.mock.calls[0]
        expect(url).toMatch(/^\/version\.json\?t=\d+$/)
        expect(options).toEqual({ cache: 'no-store' })
    })

    it('confere de novo quando a aba volta a ficar visível', async () => {
        serve('v1')
        render(<Probe current="v1" />)
        serve('v2')
        await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
        await wait(0)
        expect(screen.getByText('nova versão')).toBeTruthy()
    })

    it('ignora falha de rede, resposta inválida e build sem versão (desenvolvimento)', async () => {
        globalThis.fetch = vi.fn().mockRejectedValue(new Error('offline'))
        const { unmount } = render(<Probe current="v1" />)
        await wait(VERSION_CHECK_INTERVAL_MS)
        expect(screen.getByText('atual')).toBeTruthy()
        unmount()

        globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) })
        const second = render(<Probe current="v1" />)
        await wait(VERSION_CHECK_INTERVAL_MS)
        expect(screen.getByText('atual')).toBeTruthy()
        second.unmount()

        serve('v2')
        render(<Probe current="" />)
        await wait(VERSION_CHECK_INTERVAL_MS)
        expect(screen.getByText('atual')).toBeTruthy()
        expect(globalThis.fetch).not.toHaveBeenCalled()
    })
})
