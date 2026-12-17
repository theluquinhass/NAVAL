import { useState, useSyncExternalStore } from 'react'
import { useToast } from '../components/ui/feedbackContext.js'
import { dismissInstall, installMode, promptInstall, subscribeInstall, wasInstallDismissed } from '../utils/installApp.js'

/** State of the "Instalar o app" invitation, shared by the banner and the menu. */
export function useInstallApp() {
    const notify = useToast()
    const mode = useSyncExternalStore(subscribeInstall, installMode)
    const [dismissed, setDismissed] = useState(() => wasInstallDismissed())
    const [helpOpen, setHelpOpen] = useState(false)
    const canInstall = mode !== null && mode !== 'installed'

    function dismiss() {
        dismissInstall()
        setDismissed(true)
    }

    async function install() {
        if (mode !== 'prompt') {
            setHelpOpen(true)
            return
        }
        try {
            if (await promptInstall()) notify('NAVAL instalado. Abra pelo ícone novo no seu celular.')
            else dismiss()
        } catch {
            setHelpOpen(true)
        }
    }

    return { mode, canInstall, invite: canInstall && !dismissed, helpOpen, install, dismiss, closeHelp: () => setHelpOpen(false) }
}
