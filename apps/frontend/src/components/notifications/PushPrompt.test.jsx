// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../utils/push.js', () => ({
    pushSupport: vi.fn(),
    notificationPermission: vi.fn(),
    syncPushSubscription: vi.fn()
}))

const push = await import('../../utils/push.js')
const { default: PushPrompt } = await import('./PushPrompt.jsx')

function renderAt(path = '/dashboard') {
    return render(<MemoryRouter initialEntries={[path]}><PushPrompt /></MemoryRouter>)
}

beforeEach(() => {
    window.localStorage.clear()
    push.pushSupport.mockReturnValue('ready')
    push.notificationPermission.mockReturnValue('default')
    push.syncPushSubscription.mockResolvedValue(null)
})
afterEach(() => vi.clearAllMocks())

describe('sugestão de ativar notificação no celular', () => {
    it('sugere ativar e leva para Configurações › Notificações', async () => {
        renderAt()
        const link = await screen.findByRole('link', { name: 'Ativar notificações' })
        expect(link.getAttribute('href')).toBe('/dashboard/settings?tab=notifications')
    })

    it('"Agora não" some e não volta', async () => {
        const first = renderAt()
        fireEvent.click(await screen.findByRole('button', { name: 'Agora não' }))
        expect(screen.queryByRole('link', { name: 'Ativar notificações' })).toBeNull()
        first.unmount()

        renderAt()
        await waitFor(() => expect(push.pushSupport).toHaveBeenCalled())
        expect(screen.queryByRole('link', { name: 'Ativar notificações' })).toBeNull()
    })

    it('não aparece com o aparelho já ativado, sem suporte ou com permissão negada', async () => {
        push.syncPushSubscription.mockResolvedValue({ endpoint: 'https://fcm.googleapis.com/x' })
        const { unmount } = renderAt()
        await waitFor(() => expect(push.syncPushSubscription).toHaveBeenCalled())
        expect(screen.queryByRole('link', { name: 'Ativar notificações' })).toBeNull()
        unmount()

        push.pushSupport.mockReturnValue('unsupported')
        renderAt().unmount()
        push.pushSupport.mockReturnValue('ready')
        push.notificationPermission.mockReturnValue('denied')
        renderAt()
        expect(screen.queryByRole('link', { name: 'Ativar notificações' })).toBeNull()
    })

    it('no iPhone sem instalar também sugere (lá estão as instruções)', async () => {
        push.pushSupport.mockReturnValue('ios-install')
        renderAt()
        expect(await screen.findByRole('link', { name: 'Ativar notificações' })).toBeTruthy()
    })

    it('não aparece na própria tela de notificações', async () => {
        renderAt('/dashboard/settings?tab=notifications')
        await waitFor(() => expect(push.syncPushSubscription).toHaveBeenCalled())
        expect(screen.queryByRole('link', { name: 'Ativar notificações' })).toBeNull()
    })
})
