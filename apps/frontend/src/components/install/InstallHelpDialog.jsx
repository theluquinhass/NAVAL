import Dialog from '../ui/Dialog.jsx'
import { AndroidSteps, InAppSteps, IosSteps } from './InstallSteps.jsx'

const STEPS = { ios: IosSteps, 'in-app': InAppSteps }

export default function InstallHelpDialog({ mode, onClose }) {
    const Steps = STEPS[mode] ?? AndroidSteps
    return (
        <Dialog title="Instalar o NAVAL no celular" titleId="install-help-title" description="O ícone fica na tela inicial e o NAVAL abre em tela cheia, sem baixar nada de loja." onClose={onClose}>
            <Steps />
            <button type="button" className="ui-button ui-button--primary" onClick={onClose}>Entendi</button>
        </Dialog>
    )
}
