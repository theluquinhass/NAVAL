import Icon from '../ui/Icon.jsx'
import './install.css'

/** "Adicionar à Tela de Início" on iPhone; Apple has no install button. */
export function IosSteps() {
    return (
        <ol className="install-steps">
            <li>Toque em <strong>Compartilhar</strong> <Icon name="share" className="install-steps__icon" />. Se não aparecer, toque antes nos três pontinhos ao lado do endereço.</li>
            <li>Role a lista e escolha <strong>Adicionar à Tela de Início</strong>. Se aparecer a opção de abrir como app, deixe ligada.</li>
            <li>Abra o NAVAL pelo ícone novo, entre na sua conta e ative as notificações.</li>
        </ol>
    )
}

export function AndroidSteps() {
    return (
        <ol className="install-steps">
            <li>Abra o menu do navegador (os três pontinhos ou os três risquinhos).</li>
            <li>Escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong> e confirme.</li>
            <li>Abra o NAVAL pelo ícone novo e ative as notificações.</li>
        </ol>
    )
}

export function InAppSteps() {
    return (
        <ol className="install-steps">
            <li>Esta página abriu dentro de outro aplicativo, que não deixa instalar. Toque nos três pontinhos e escolha <strong>Abrir no navegador</strong>.</li>
            <li>Se não aparecer, abra o Chrome ou o Safari e digite <strong>{window.location.host}</strong>.</li>
            <li>Entre na sua conta e toque em <strong>Instalar o app</strong> no menu.</li>
        </ol>
    )
}
