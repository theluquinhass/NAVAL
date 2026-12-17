// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../utils/installApp.js', () => ({
    installMode: vi.fn(),
    subscribeInstall: () => () => {},
    promptInstall: vi.fn(),
    dismissInstall: vi.fn(),
    wasInstallDismissed: vi.fn()
}))
vi.mock('../notifications/PushPrompt.jsx', () => ({ default: () => <p>Convite de notificação</p> }))

const installApp = await import('../../utils/installApp.js')
const { useInstallApp } = await import('../../hooks/useInstallApp.js')
const { default: AppPrompts } = await import('./AppPrompts.jsx')
const { default: InstallHelpDialog } = await import('./InstallHelpDialog.jsx')

function Harness() {
    const app = useInstallApp()
    return <><AppPrompts app={app} />{app.helpOpen && <InstallHelpDialog mode={app.mode} onClose={app.closeHelp} />}</>
}

function renderAt(path = '/dashboard') {
    return render(<MemoryRouter initialEntries={[path]}><Harness /></MemoryRouter>)
}

beforeEach(() => {
    vi.clearAllMocks()
    installApp.installMode.mockReturnValue('ios')
    installApp.wasInstallDismissed.mockReturnValue(false)
})

describe('convites do painel no celular', () => {
    it('iPhone: convida a instalar e mostra o passo a passo, sem o convite de notificação junto', () => {
        renderAt()
        expect(screen.queryByText('Convite de notificação')).toBeNull()
        fireEvent.click(screen.getByRole('button', { name: 'Instalar app' }))
        expect(screen.getByRole('dialog', { name: 'Instalar o NAVAL no celular' })).toBeTruthy()
        expect(screen.getByText('Adicionar à Tela de Início')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Entendi' }))
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('dentro de outro aplicativo ensina a abrir no navegador', () => {
        installApp.installMode.mockReturnValue('in-app')
        renderAt()
        fireEvent.click(screen.getByRole('button', { name: 'Instalar app' }))
        expect(screen.getByText('Abrir no navegador')).toBeTruthy()
    })

    it('Android: abre a instalação do Chrome; recusar conta como "Agora não"', async () => {
        installApp.installMode.mockReturnValue('prompt')
        installApp.promptInstall.mockResolvedValue(false)
        renderAt()
        fireEvent.click(screen.getByRole('button', { name: 'Instalar app' }))
        await vi.waitFor(() => expect(installApp.dismissInstall).toHaveBeenCalled())
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('"Agora não" esconde e só convida para notificação na próxima visita', () => {
        const first = renderAt()
        fireEvent.click(screen.getByRole('button', { name: 'Agora não' }))
        expect(installApp.dismissInstall).toHaveBeenCalled()
        expect(screen.queryByRole('button', { name: 'Instalar app' })).toBeNull()
        expect(screen.queryByText('Convite de notificação')).toBeNull()
        first.unmount()

        installApp.wasInstallDismissed.mockReturnValue(true)
        renderAt()
        expect(screen.getByText('Convite de notificação')).toBeTruthy()
    })

    it('com o app instalado oferece as notificações', () => {
        installApp.installMode.mockReturnValue('installed')
        renderAt()
        expect(screen.getByText('Convite de notificação')).toBeTruthy()
    })

    it('não aparece na tela de notificações', () => {
        renderAt('/dashboard/settings?tab=notifications')
        expect(screen.queryByRole('button', { name: 'Instalar app' })).toBeNull()
    })
})
