// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../utils/push.js', () => ({
    pushSupport: vi.fn(),
    notificationPermission: vi.fn(),
    syncPushSubscription: vi.fn(),
    enablePush: vi.fn(),
    disablePush: vi.fn()
}))
vi.mock('../../../services/notificationApi.js', () => ({ sendTestPush: vi.fn() }))

const push = await import('../../../utils/push.js')
const api = await import('../../../services/notificationApi.js')
const { default: PushSection } = await import('./PushSection.jsx')

const DEVICE = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', unsubscribe: vi.fn(async () => true) }

beforeEach(() => {
    push.pushSupport.mockReturnValue('ready')
    push.notificationPermission.mockReturnValue('default')
    push.syncPushSubscription.mockResolvedValue(null)
})
afterEach(() => vi.clearAllMocks())

describe('Notificação no celular (Configurações)', () => {
    it('ativa neste aparelho e depois permite enviar um teste e desativar', async () => {
        push.enablePush.mockResolvedValue(DEVICE)
        render(<PushSection />)

        fireEvent.click(await screen.findByRole('button', { name: 'Ativar notificações neste celular' }))
        expect(await screen.findByText(/Notificações ativadas neste aparelho/)).toBeTruthy()

        fireEvent.click(screen.getByRole('button', { name: 'Enviar notificação de teste' }))
        await waitFor(() => expect(api.sendTestPush).toHaveBeenCalledWith(DEVICE.endpoint))

        push.disablePush.mockResolvedValue()
        fireEvent.click(screen.getByRole('button', { name: 'Desativar neste aparelho' }))
        expect(await screen.findByRole('button', { name: 'Ativar notificações neste celular' })).toBeTruthy()
    })

    it('permissão recusada explica como liberar', async () => {
        push.enablePush.mockRejectedValue(new Error('PUSH_DENIED'))
        render(<PushSection />)
        fireEvent.click(await screen.findByRole('button', { name: 'Ativar notificações neste celular' }))
        expect(await screen.findByText(/Você não permitiu as notificações/)).toBeTruthy()
    })

    it('bloqueadas no navegador: não oferece o botão e diz onde liberar', async () => {
        push.notificationPermission.mockReturnValue('denied')
        render(<PushSection />)
        expect(await screen.findByText(/estão bloqueadas neste navegador/)).toBeTruthy()
        expect(screen.queryByRole('button', { name: /Ativar/ })).toBeNull()
    })

    it('iPhone fora da Tela de Início mostra o passo a passo', () => {
        push.pushSupport.mockReturnValue('ios-install')
        render(<PushSection />)
        expect(screen.getByText('Adicionar à Tela de Início')).toBeTruthy()
        expect(screen.queryByRole('button', { name: /Ativar/ })).toBeNull()
    })

    it('navegador sem suporte avisa o que usar', () => {
        push.pushSupport.mockReturnValue('unsupported')
        render(<PushSection />)
        expect(screen.getByText(/Este navegador não recebe notificações/)).toBeTruthy()
    })

    it('aparelho desativado pelo navegador (410 no teste) volta a oferecer Ativar', async () => {
        push.syncPushSubscription.mockResolvedValue(DEVICE)
        api.sendTestPush.mockRejectedValue({ response: { status: 410, data: { error: 'O navegador desativou as notificações deste aparelho. Ative de novo.' } } })
        render(<PushSection />)

        fireEvent.click(await screen.findByRole('button', { name: 'Enviar notificação de teste' }))

        expect(await screen.findByRole('button', { name: 'Ativar notificações neste celular' })).toBeTruthy()
        expect(DEVICE.unsubscribe).toHaveBeenCalled()
        expect(screen.getByText(/desativou as notificações deste aparelho/)).toBeTruthy()
    })

    it('erro do navegador aparece em português', async () => {
        push.enablePush.mockRejectedValue(new DOMException('Registration failed - push service error', 'AbortError'))
        render(<PushSection />)
        fireEvent.click(await screen.findByRole('button', { name: 'Ativar notificações neste celular' }))
        expect(await screen.findByText('Não foi possível ativar as notificações.')).toBeTruthy()
        expect(screen.queryByText(/Registration failed/)).toBeNull()
    })

    it('aparelho já ativado mostra o estado ativo', async () => {
        push.syncPushSubscription.mockResolvedValue(DEVICE)
        render(<PushSection />)
        expect(await screen.findByText('Ativadas neste aparelho.')).toBeTruthy()
    })
})
