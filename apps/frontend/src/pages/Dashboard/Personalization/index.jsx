import { useEffect, useState } from 'react'
import { useProfile } from '../../../hooks/useProfile.js'
import { getBookingPage, saveBookingPage } from '../../../services/bookingPageApi.js'
import { BOOKING_ACCENTS, MAX_WELCOME_LENGTH } from '../../../utils/bookingPage.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import BookingPagePreview from './BookingPagePreview.jsx'
import PhotoField from './PhotoField.jsx'
import Feedback from '../Settings/SettingsFeedback.jsx'
import '../../Booking/accents.css'
import '../management.css'
import '../Settings/settings.css'
import './personalization.css'

const formOf = (page) => ({ accent: page.accent, welcomeMessage: page.welcomeMessage ?? '' })

function AccentPicker({ value, onChange }) {
    return (
        <fieldset className="accent-picker">
            <legend>Cor da página</legend>
            <div className="accent-picker__options">
                {BOOKING_ACCENTS.map(({ id, label }) => (
                    <label key={label} className="accent-picker__option" data-accent={id || undefined}>
                        <input type="radio" name="booking-accent" checked={value === id} onChange={() => onChange(id)} />
                        <span className="accent-picker__swatch" aria-hidden="true" />
                        {label}
                    </label>
                ))}
            </div>
        </fieldset>
    )
}

export default function Personalization() {
    const profile = useProfile()
    const [page, setPage] = useState(null)
    const [form, setForm] = useState(null)
    const [loadError, setLoadError] = useState('')
    const [saving, setSaving] = useState(false)
    const [feedback, setFeedback] = useState(null)
    const loaded = page !== null

    useEffect(() => {
        let active = true
        getBookingPage()
            .then((current) => {
                if (!active) return
                setPage(current)
                setForm(formOf(current))
            })
            .catch((error) => { if (active) setLoadError(getErrorMessage(error, 'Não foi possível carregar a personalização.')) })
        return () => { active = false }
    }, [])

    function change(field, value) {
        setFeedback(null)
        setForm((current) => ({ ...current, [field]: value }))
    }

    async function handleSubmit(event) {
        event.preventDefault()
        setSaving(true)
        setFeedback(null)
        try {
            const saved = await saveBookingPage(form)
            setPage(saved)
            setForm(formOf(saved))
            setFeedback({ type: 'success', text: 'Cor e mensagem salvas. Já aparecem na sua página.' })
        } catch (error) {
            setFeedback({ type: 'error', text: getErrorMessage(error, 'Não foi possível salvar a personalização.') })
        } finally {
            setSaving(false)
        }
    }

    const unsaved = loaded && (form.accent !== page.accent || form.welcomeMessage.trim() !== (page.welcomeMessage ?? ''))

    return (
        <main className="dashboard-management">
            <header className="dashboard-management__header">
                <p className="dashboard-eyebrow">Barbearia</p>
                <h1>Personalização</h1>
                <p>Deixe a página de agendamento e o link com a cara da sua barbearia.</p>
            </header>

            {loadError && <p role="alert">{loadError}</p>}
            {!loaded && !loadError && <p role="status">Carregando personalização...</p>}

            {loaded && (
                <div className="dashboard-management__panel personalization">
                    <div className="personalization__controls">
                        <PhotoField
                            kind="cover"
                            path={page.coverPath}
                            onChange={setPage}
                            hint="Aparece quando você envia o link no WhatsApp e no topo da sua página. Fica melhor com uma foto deitada."
                        />
                        <PhotoField
                            kind="logo"
                            path={page.logoPath}
                            onChange={setPage}
                            hint="Aparece ao lado do título da sua página, no lugar do “N” do NAVAL."
                        />
                        <p className="personalization__note">
                            Use só fotos suas ou que você tem autorização para usar. Se aparecer algum cliente, peça a permissão dele antes. As fotos ficam públicas.
                        </p>

                        <form className="settings__form" onSubmit={handleSubmit}>
                            <AccentPicker value={form.accent} onChange={(accent) => change('accent', accent)} />
                            <label htmlFor="booking-welcome">
                                Mensagem de boas-vindas
                                <textarea
                                    id="booking-welcome"
                                    rows={3}
                                    maxLength={MAX_WELCOME_LENGTH}
                                    value={form.welcomeMessage}
                                    placeholder="Ex.: Bem-vindo! Escolha seu horário e venha tomar um café com a gente."
                                    aria-describedby="booking-welcome-hint"
                                    onChange={(event) => change('welcomeMessage', event.target.value)}
                                />
                                <small id="booking-welcome-hint" className="settings__slug-preview">
                                    {form.welcomeMessage.length} de {MAX_WELCOME_LENGTH} caracteres. Em branco, usamos o texto padrão.
                                </small>
                            </label>
                            <Feedback value={feedback} />
                            <div className="dashboard-management__actions">
                                <button className="ui-button ui-button--primary" type="submit" disabled={saving}>
                                    {saving ? 'Salvando...' : 'Salvar cor e mensagem'}
                                </button>
                                {profile?.slug && (
                                    <a className="ui-button ui-button--ghost" href={`/book/${encodeURIComponent(profile.slug)}`} target="_blank" rel="noopener noreferrer">Ver página</a>
                                )}
                                {unsaved && <span className="personalization__unsaved">Alterações ainda não salvas.</span>}
                            </div>
                        </form>
                    </div>

                    <div className="personalization__preview">
                        <BookingPagePreview
                            name={profile?.name ?? ''}
                            slug={profile?.slug ?? ''}
                            page={{ ...page, accent: form.accent, welcomeMessage: form.welcomeMessage.trim() }}
                        />
                        <p className="personalization__note">
                            O WhatsApp pode mostrar a imagem antiga por algum tempo depois da troca. Mensagens já enviadas não mudam.
                        </p>
                    </div>
                </div>
            )}
        </main>
    )
}
