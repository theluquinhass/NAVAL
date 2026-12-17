// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../utils/push.js', () => ({
    pushSupport: vi.fn(),
    notificationPermission: vi.fn(),
    syncPushSubscription: vi.fn(),
    enablePush: vi.fn()
}))

const push = await import('../../utils/push.js')
const { default: PushPrompt } = await import('./PushPrompt.jsx')

function renderPrompt() {
    return render(<PushPrompt />)
}

beforeEach(() => {
    window.localStorage.clear()
    push.pushSupport.mockReturnValue('ready')
    push.notificationPermission.mockReturnValue('default')
    push.syncPushSubscription.mockResolvedValue(null)
})
afterEach(() => vi.clearAllMocks())

describe('sugestão de ativar notificação no celular', () => {
    it('ativa com um toque e some', async () => {
        push.enablePush.mockResolvedValue({ endpoint: 'https://fcm.googleapis.com/x' })
        renderPrompt()
        fireEvent.click(await screen.findByRole('button', { name: 'Ativar notificações' }))
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Ativar notificações' })).toBeNull())
        expect(push.enablePush).toHaveBeenCalledTimes(1)
    })

    it('permissão recusada explica como liberar', async () => {
        push.enablePush.mockRejectedValue(new Error('PUSH_DENIED'))
        renderPrompt()
        fireEvent.click(await screen.findByRole('button', { name: 'Ativar notificações' }))
        expect(await screen.findByText(/Você não permitiu as notificações/)).toBeTruthy()
    })

    it('"Agora não" no navegador não esconde o convite no app instalado', async () => {
        window.localStorage.setItem('naval:push-prompt-dismissed', '1')
        vi.stubGlobal('matchMedia', () => ({ matches: true }))
        renderPrompt()
        expect(await screen.findByRole('button', { name: 'Ativar notificações' })).toBeTruthy()
        vi.unstubAllGlobals()
    })

    it('"Agora não" some e não volta', async () => {
        const first = renderPrompt()
        fireEvent.click(await screen.findByRole('button', { name: 'Agora não' }))
        expect(screen.queryByRole('button', { name: 'Ativar notificações' })).toBeNull()
        first.unmount()

        renderPrompt()
        await waitFor(() => expect(push.pushSupport).toHaveBeenCalled())
        expect(screen.queryByRole('button', { name: 'Ativar notificações' })).toBeNull()
    })

    it('não aparece com o aparelho já ativado, sem suporte ou com permissão negada', async () => {
        push.syncPushSubscription.mockResolvedValue({ endpoint: 'https://fcm.googleapis.com/x' })
        const { unmount } = renderPrompt()
        await waitFor(() => expect(push.syncPushSubscription).toHaveBeenCalled())
        expect(screen.queryByRole('button', { name: 'Ativar notificações' })).toBeNull()
        unmount()

        push.pushSupport.mockReturnValue('unsupported')
        renderPrompt().unmount()
        push.pushSupport.mockReturnValue('ready')
        push.notificationPermission.mockReturnValue('denied')
        renderPrompt()
        expect(screen.queryByRole('button', { name: 'Ativar notificações' })).toBeNull()
    })

    it('no iPhone fora do app não aparece: antes é preciso instalar', () => {
        push.pushSupport.mockReturnValue('ios-install')
        renderPrompt()
        expect(screen.queryByRole('button', { name: 'Ativar notificações' })).toBeNull()
    })
})
