import { useEffect, useState } from 'react'
import { NOTIFICATION_SETTINGS_EVENT } from '../../../hooks/useBookingNotifications.js'
import { getNotificationSettings, saveNotificationSettings } from '../../../services/notificationApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { playNotificationSound } from '../../../utils/notificationSound.js'
import Feedback from './SettingsFeedback.jsx'
import PushSection from './PushSection.jsx'

export default function NotificationsPanel({ activeTab }) {
    const isActive = activeTab === 'notifications'
    const [settings, setSettings] = useState(null)
    const [loadError, setLoadError] = useState('')
    const [saving, setSaving] = useState(false)
    const [feedback, setFeedback] = useState(null)

    useEffect(() => {
        if (!isActive) return undefined
        let active = true
        getNotificationSettings()
            .then((loaded) => { if (active) { setSettings(loaded); setLoadError('') } })
            .catch((error) => { if (active) setLoadError(getErrorMessage(error, 'Não foi possível carregar as notificações.')) })
        return () => { active = false }
    }, [isActive])

    function toggle(field) {
        setFeedback(null)
        setSettings((current) => ({ ...current, [field]: !current[field] }))
    }

    async function handleSubmit(event) {
        event.preventDefault()
        setSaving(true)
        setFeedback(null)
        try {
            const saved = await saveNotificationSettings(settings)
            setSettings(saved)
            window.dispatchEvent(new CustomEvent(NOTIFICATION_SETTINGS_EVENT, { detail: saved }))
            setFeedback({ type: 'success', text: 'Notificações salvas.' })
        } catch (error) {
            setFeedback({ type: 'error', text: getErrorMessage(error, 'Não foi possível salvar as notificações.') })
        } finally {
            setSaving(false)
        }
    }

    return (
        <section className="dashboard-management__panel settings__panel" role="tabpanel" id="settings-panel-notifications" aria-labelledby="settings-tab-notifications" hidden={!isActive}>
            <div className="dashboard-management__panel-heading">
                <h2>Notificações</h2>
                <p>Como avisar você quando um cliente agenda pelo seu link.</p>
            </div>

            <Feedback value={feedback} />
            {loadError && <p role="alert">{loadError}</p>}
            {!settings && !loadError && <p role="status">Carregando notificações...</p>}

            {settings && (
                <form className="settings__form" onSubmit={handleSubmit}>
                    <label className="settings__toggle" htmlFor="notify-email">
                        <input id="notify-email" type="checkbox" checked={settings.email} onChange={() => toggle('email')} />
                        <span>
                            <strong>Avisar por e-mail a cada agendamento pelo link</strong>
                            <small>Chega no e-mail da sua conta com cliente, serviço e horário.</small>
                        </span>
                    </label>
                    <label className="settings__toggle" htmlFor="notify-sound">
                        <input id="notify-sound" type="checkbox" checked={settings.sound} onChange={() => toggle('sound')} />
                        <span>
                            <strong>Tocar som no painel quando chegar agendamento</strong>
                            <small>Com o painel aberto, o aviso aparece na tela; o som só toca depois que você clicar em algo na página.</small>
                        </span>
                    </label>
                    <div className="dashboard-management__actions">
                        <button className="ui-button ui-button--primary" type="submit" disabled={saving}>
                            {saving ? 'Salvando...' : 'Salvar notificações'}
                        </button>
                        <button className="ui-button ui-button--secondary" type="button" onClick={playNotificationSound}>Testar som</button>
                    </div>
                </form>
            )}

            {isActive && <PushSection />}
        </section>
    )
}
