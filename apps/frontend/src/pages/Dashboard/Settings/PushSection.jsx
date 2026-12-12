import { useEffect, useState } from 'react'
import { sendTestPush } from '../../../services/notificationApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { disablePush, enablePush, notificationPermission, pushSupport, syncPushSubscription } from '../../../utils/push.js'
import Feedback from './SettingsFeedback.jsx'

const PUSH_ERRORS = { 503: 'As notificações no celular ainda não estão disponíveis.', 410: 'O navegador desativou as notificações deste aparelho. Ative de novo.' }

function errorText(error, fallback) {
    if (error?.message === 'PUSH_DENIED') return 'Você não permitiu as notificações. Libere nas configurações do navegador e tente de novo.'
    if (error?.message === 'PUSH_NOT_CONFIGURED') return PUSH_ERRORS[503]
    // Browser errors (DOMException) come in English: show our message instead.
    if (!error?.response) return fallback
    return getErrorMessage(error, fallback, PUSH_ERRORS)
}

// The server no longer has this device: it must be turned on again.
const DEVICE_LOST_STATUSES = [404, 410]

function IosInstructions() {
    return (
        <div className="settings__push-help">
            <p><strong>No iPhone, as notificações só funcionam com o NAVAL na Tela de Início:</strong></p>
            <ol>
                <li>Abra o NAVAL no <strong>Safari</strong> e toque em <strong>Compartilhar</strong> (o quadrado com a seta para cima).</li>
                <li>Escolha <strong>Adicionar à Tela de Início</strong> e confirme.</li>
                <li>Abra o NAVAL pelo ícone novo e volte a esta tela para ativar.</li>
            </ol>
            <small>Precisa do iOS 16.4 ou mais novo.</small>
        </div>
    )
}

// "Notificação no celular": turns push on or off for this device.
export default function PushSection() {
    const [support] = useState(() => pushSupport())
    const [permission, setPermission] = useState(() => notificationPermission())
    const [subscription, setSubscription] = useState(null)
    const [checking, setChecking] = useState(support === 'ready')
    const [busy, setBusy] = useState(false)
    const [feedback, setFeedback] = useState(null)

    useEffect(() => {
        if (support !== 'ready') return undefined
        let active = true
        // Saves this device again, so "Ativadas" always means the server sends here.
        syncPushSubscription()
            .then((current) => { if (active) setSubscription(current) })
            .catch((error) => {
                if (active) setFeedback({ type: 'error', text: errorText(error, 'Não foi possível confirmar as notificações deste aparelho. Desative e ative de novo.') })
            })
            .finally(() => { if (active) setChecking(false) })
        return () => { active = false }
    }, [support])

    async function run(action, success, fallback) {
        setBusy(true)
        setFeedback(null)
        try {
            await action()
            if (success) setFeedback({ type: 'success', text: success })
        } catch (error) {
            setFeedback({ type: 'error', text: errorText(error, fallback) })
        } finally {
            setPermission(notificationPermission())
            setBusy(false)
        }
    }

    const enable = () => run(async () => setSubscription(await enablePush()),
        'Notificações ativadas neste aparelho. Toque em "Enviar notificação de teste" para conferir.',
        'Não foi possível ativar as notificações.')
    const disable = () => run(async () => { await disablePush(); setSubscription(null) },
        'Notificações desativadas neste aparelho.', 'Não foi possível desativar as notificações.')
    const test = () => run(async () => {
        try {
            await sendTestPush(subscription.endpoint)
        } catch (error) {
            if (DEVICE_LOST_STATUSES.includes(error?.response?.status)) {
                await subscription.unsubscribe().catch(() => {})
                setSubscription(null)
            }
            throw error
        }
    },
        'Notificação de teste enviada. Ela deve aparecer em alguns segundos.', 'Não foi possível enviar a notificação de teste.')

    return (
        <section className="settings__push" aria-labelledby="push-heading">
            <h3 id="push-heading">Notificação no celular</h3>
            <p className="settings__push-lead">Receba os agendamentos novos do seu link no celular, mesmo com o painel fechado e a tela bloqueada. Ative em cada aparelho que você usa.</p>
            <Feedback value={feedback} />

            {support === 'unsupported' && (
                <p>Este navegador não recebe notificações. No Android, use o Chrome. No iPhone, adicione o NAVAL à Tela de Início.</p>
            )}
            {support === 'ios-install' && <IosInstructions />}
            {support === 'ready' && checking && <p>Verificando este aparelho...</p>}
            {support === 'ready' && !checking && !subscription && permission === 'denied' && (
                <p>As notificações estão bloqueadas neste navegador. Libere nas configurações do site (o ícone ao lado do endereço) e recarregue a página.</p>
            )}
            {support === 'ready' && !checking && !subscription && permission !== 'denied' && (
                <div className="dashboard-management__actions">
                    <button className="ui-button ui-button--primary" type="button" onClick={enable} disabled={busy}>
                        {busy ? 'Ativando...' : 'Ativar notificações neste celular'}
                    </button>
                </div>
            )}
            {support === 'ready' && !checking && subscription && (
                <>
                    <p><strong>Ativadas neste aparelho.</strong> Você recebe um aviso a cada agendamento pelo link, sem o nome do cliente na tela bloqueada.</p>
                    <div className="dashboard-management__actions">
                        <button className="ui-button ui-button--primary" type="button" onClick={test} disabled={busy}>Enviar notificação de teste</button>
                        <button className="ui-button ui-button--secondary" type="button" onClick={disable} disabled={busy}>Desativar neste aparelho</button>
                    </div>
                </>
            )}
        </section>
    )
}
