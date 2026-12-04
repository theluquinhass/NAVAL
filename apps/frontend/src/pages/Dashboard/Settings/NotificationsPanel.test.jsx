// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/notificationApi.js', () => ({
    getNotificationSettings: vi.fn(),
    saveNotificationSettings: vi.fn()
}))
vi.mock('../../../utils/notificationSound.js', () => ({ playNotificationSound: vi.fn() }))

const api = await import('../../../services/notificationApi.js')
const { playNotificationSound } = await import('../../../utils/notificationSound.js')
const { NOTIFICATION_SETTINGS_EVENT } = await import('../../../hooks/useBookingNotifications.js')
const { default: NotificationsPanel } = await import('./NotificationsPanel.jsx')

afterEach(() => vi.clearAllMocks())

describe('Configurações – Notificações', () => {
    it('carrega, altera e salva as preferências de aviso', async () => {
        api.getNotificationSettings.mockResolvedValue({ email: true, sound: true })
        api.saveNotificationSettings.mockResolvedValue({ email: false, sound: true })
        const listener = vi.fn()
        window.addEventListener(NOTIFICATION_SETTINGS_EVENT, listener)
        render(<NotificationsPanel activeTab="notifications" />)

        const email = await screen.findByRole('checkbox', { name: /Avisar por e-mail/ })
        expect(email.checked).toBe(true)
        fireEvent.click(email)
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar notificações' })) })

        expect(api.saveNotificationSettings).toHaveBeenCalledWith({ email: false, sound: true })
        expect(screen.getByRole('status').textContent).toContain('Notificações salvas.')
        expect(listener.mock.calls[0][0].detail).toEqual({ email: false, sound: true })
        window.removeEventListener(NOTIFICATION_SETTINGS_EVENT, listener)
    })

    it('só carrega quando a aba é aberta e permite testar o som', async () => {
        api.getNotificationSettings.mockResolvedValue({ email: true, sound: true })
        const { rerender } = render(<NotificationsPanel activeTab="business" />)
        expect(api.getNotificationSettings).not.toHaveBeenCalled()

        rerender(<NotificationsPanel activeTab="notifications" />)
        fireEvent.click(await screen.findByRole('button', { name: 'Testar som' }))
        expect(playNotificationSound).toHaveBeenCalled()
    })
})
