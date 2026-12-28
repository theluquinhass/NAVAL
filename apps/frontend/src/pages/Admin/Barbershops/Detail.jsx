import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Dialog from '../../../components/ui/Dialog.jsx'
import { getBarbershop, grantFreeDays, removeBookingImage, updateBillingStatus } from '../../../services/adminApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { formatDateOnly, formatTimestampDate, freeDaysBlockedReason, planOf, subscriptionOf } from '../../../utils/billing.js'
import StatusBadge from '../StatusBadge.jsx'
import { STATUS_LABEL } from '../adminStatus.js'
import FreeDaysDialog from './FreeDaysDialog.jsx'
import BookingPhotos from './BookingPhotos.jsx'
import '../admin.css'

const ACTIONS = [
    { status: 'active',   label: 'Marcar ativa',        variant: 'success' },
    { status: 'exempt',   label: 'Marcar isenta',        variant: 'neutral' },
    {
        status: 'past_due',
        label: 'Marcar inadimplente',
        variant: 'warning',
        confirm: 'Marcar a assinatura como inadimplente? Depois da carência, o painel e a página de agendamento da barbearia são bloqueados.',
    },
    {
        status: 'canceled',
        label: 'Cancelar assinatura',
        variant: 'danger',
        confirm: 'Cancelar a assinatura desta barbearia? A cobrança no Asaas também é cancelada, e o acesso ao painel e à página de agendamento termina no fim do período já pago.',
    },
]

// One-to-one embed (barbershop_id is unique); accept a list too.
function referralLinkOf(shop) {
    const signup = Array.isArray(shop.referral_signups) ? shop.referral_signups[0] : shop.referral_signups
    return signup?.referral_links ?? null
}

const FREE_DAYS_PENDING = 'free-days'

// Warnings for actions that change Asaas too (same rules as the API):
// - "Marcar ativa" on a pending/past_due row forgives the overdue charges and
//   gives access until the next charge;
// - "Marcar isenta" stops the Asaas subscription (the owner stops paying).
function withAsaasWarning(action, sub) {
    if (!sub.asaas_subscription_id) return action
    if (action.status === 'active' && ['pending', 'past_due'].includes(sub.status)) {
        return {
            ...action,
            confirm: 'Marcar como ativa perdoa o que está atrasado: as cobranças já vencidas no Asaas serão canceladas e o barbeiro não vai precisar pagá-las. O acesso fica liberado até a próxima cobrança, que continua valendo. Para liberar dias sem nenhuma cobrança, use "Dar dias grátis".'
        }
    }
    if (action.status === 'exempt') {
        return {
            ...action,
            confirm: 'Marcar como isenta cancela a assinatura no Asaas: o barbeiro não será mais cobrado e usa o NAVAL de graça, sem prazo.'
        }
    }
    return action
}

// The write worked but the API could not re-read the barbershop.
const RELOAD_HINT = ' Atualize a página para ver os dados novos.'

function freeDaysSuccess(sub) {
    const day = formatDateOnly(sub?.current_period_end)
    if (sub?.status === 'active' && sub.asaas_subscription_id) return `Dias grátis aplicados. Próxima cobrança em ${day}.`
    if (sub?.status === 'trial') return `Dias grátis aplicados. Teste grátis até ${day}.`
    return `Dias grátis aplicados. O período termina em ${day}.`
}

function InfoRow({ label, children }) {
    return (
        <div className="admin-info-row">
            <dt>{label}</dt>
            <dd>{children ?? '—'}</dd>
        </div>
    )
}

function activeSuccess(canceledCharges) {
    if (!canceledCharges) return 'Status alterado para "Ativa".'
    const charges = canceledCharges === 1 ? '1 cobrança vencida foi cancelada' : `${canceledCharges} cobranças vencidas foram canceladas`
    return `Status alterado para "Ativa". ${charges} no Asaas.`
}

function ConfirmStatusDialog({ action, onConfirm, onClose }) {
    const confirmClass = action.variant === 'danger' || action.variant === 'warning' ? 'ui-button--danger' : 'ui-button--primary'
    return (
        <Dialog title={`${action.label}?`} titleId="admin-confirm-status-title" onClose={onClose}>
            <p>{action.confirm}</p>
            <div className="ui-dialog__actions">
                <button className="ui-button ui-button--secondary" type="button" onClick={onClose}>Voltar</button>
                <button className={`ui-button ${confirmClass}`} type="button" onClick={onConfirm}>{action.label}</button>
            </div>
        </Dialog>
    )
}

// Keyed by id: navigating to another barbershop resets loading, error and data.
export default function AdminBarbershopDetail() {
    const { id } = useParams()
    return <BarbershopDetail key={id} id={id} />
}

function BarbershopDetail({ id }) {
    const [barbershop, setBarbershop] = useState(null)
    const [events, setEvents] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [actionError, setActionError] = useState('')
    const [actionSuccess, setActionSuccess] = useState('')
    const [pending, setPending] = useState(null)
    const [confirming, setConfirming] = useState(null)
    const [choosingFreeDays, setChoosingFreeDays] = useState(false)

    useEffect(() => {
        let active = true
        getBarbershop(id)
            .then(({ barbershop: shop, events: evts }) => {
                if (active) {
                    setBarbershop(shop)
                    setEvents(evts ?? [])
                    setError('')
                }
            })
            .catch((err) => { if (active) setError(getErrorMessage(err, 'Não foi possível carregar a barbearia.')) })
            .finally(() => { if (active) setLoading(false) })
        return () => { active = false }
    }, [id])

    function requestStatusChange(action) {
        if (action.confirm) {
            setConfirming(action)
            return
        }
        handleStatusChange(action.status)
    }

    function confirmStatusChange() {
        const status = confirming.status
        setConfirming(null)
        handleStatusChange(status)
    }

    async function handleStatusChange(status) {
        setPending(status)
        setActionError('')
        setActionSuccess('')
        try {
            const { barbershop: updated, events: updatedEvents, canceledCharges, reloadRequired } = await updateBillingStatus(id, status)
            const message = status === 'active' ? activeSuccess(canceledCharges) : `Status alterado para "${STATUS_LABEL[status]}".`
            if (reloadRequired) {
                setActionSuccess(message + RELOAD_HINT)
                return
            }
            setBarbershop(updated)
            setEvents(updatedEvents ?? [])
            setActionSuccess(message)
        } catch (err) {
            setActionError(getErrorMessage(err, 'Não foi possível alterar o status.'))
        } finally {
            setPending(null)
        }
    }

    async function handleGrantFreeDays(days) {
        setPending(FREE_DAYS_PENDING)
        setActionError('')
        setActionSuccess('')
        try {
            const { barbershop: updated, events: updatedEvents, reloadRequired } = await grantFreeDays(id, days)
            setChoosingFreeDays(false)
            if (reloadRequired) {
                setActionSuccess('Dias grátis aplicados.' + RELOAD_HINT)
                return
            }
            setBarbershop(updated)
            setEvents(updatedEvents ?? [])
            setActionSuccess(freeDaysSuccess(subscriptionOf(updated)))
        } catch (err) {
            setChoosingFreeDays(false)
            setActionError(getErrorMessage(err, 'Não foi possível dar os dias grátis.'))
        } finally {
            setPending(null)
        }
    }

    async function handleRemovePhoto(kind) {
        const { barbershop: updated, events: updatedEvents, reloadRequired } = await removeBookingImage(id, kind)
        if (reloadRequired) {
            setBarbershop((current) => ({ ...current, booking_page_images: current.booking_page_images.filter((photo) => photo.kind !== kind) }))
            return
        }
        setBarbershop(updated)
        setEvents(updatedEvents ?? [])
    }

    if (loading) {
        return (
            <div className="admin-page">
                <p className="admin-page__loading" role="status">Carregando…</p>
            </div>
        )
    }

    if (error) {
        return (
            <div className="admin-page">
                <Link to="/admin/barbershops" className="admin-back">← Barbearias</Link>
                <p className="admin-feedback admin-feedback--error" role="alert">{error}</p>
            </div>
        )
    }

    const sub = subscriptionOf(barbershop)
    const referralLink = referralLinkOf(barbershop)

    return (
        <div className="admin-page">
            <Link to="/admin/barbershops" className="admin-back">← Barbearias</Link>

            <header className="admin-page__header">
                <h1>{barbershop.name}</h1>
                <p className="admin-page__slug">/{barbershop.slug}</p>
            </header>

            <div className="admin-grid">
                <section className="admin-panel" aria-labelledby="shop-info-heading">
                    <h2 id="shop-info-heading" className="admin-panel__heading">Dados da barbearia</h2>
                    <dl className="admin-info">
                        <InfoRow label="ID">{barbershop.id}</InfoRow>
                        <InfoRow label="Slug">{barbershop.slug}</InfoRow>
                        <InfoRow label="Cadastro">{formatTimestampDate(barbershop.created_at)}</InfoRow>
                        <InfoRow label="Vende produtos">{barbershop.sells_products ? 'Sim' : 'Não'}</InfoRow>
                        <InfoRow label="Veio por">
                            {referralLink ? <Link to={`/admin/referrals/${referralLink.id}`} className="admin-link">{referralLink.name}</Link> : 'Sem indicação'}
                        </InfoRow>
                    </dl>
                </section>

                <section className="admin-panel" aria-labelledby="billing-info-heading">
                    <h2 id="billing-info-heading" className="admin-panel__heading">Assinatura</h2>
                    {actionSuccess && (
                        <p className="admin-feedback admin-feedback--success" role="status">{actionSuccess}</p>
                    )}
                    {actionError && (
                        <p className="admin-feedback admin-feedback--error" role="alert">{actionError}</p>
                    )}
                    {sub ? (
                        <>
                            <dl className="admin-info">
                                <InfoRow label="Status">
                                    <StatusBadge status={sub.status} />
                                </InfoRow>
                                <InfoRow label="Plano">{sub.plan ? planOf(sub.plan).label : '—'}</InfoRow>
                                <InfoRow label="Tipo">{sub.billing_type ?? '—'}</InfoRow>
                                <InfoRow label={sub.status === 'trial' ? 'Fim do teste' : 'Fim do período'}>{formatDateOnly(sub.current_period_end)}</InfoRow>
                                <InfoRow label="Cancelamento">{formatTimestampDate(sub.canceled_at)}</InfoRow>
                                <InfoRow label="ID Asaas cliente">{sub.asaas_customer_id ?? '—'}</InfoRow>
                                <InfoRow label="ID Asaas assinatura">{sub.asaas_subscription_id ?? '—'}</InfoRow>
                            </dl>
                            <div className="admin-actions" role="group" aria-label="Alterar status da assinatura">
                                {ACTIONS.filter((a) => a.status !== sub.status).map((action) => (
                                    <button
                                        key={action.status}
                                        type="button"
                                        className={`admin-action-btn admin-action-btn--${action.variant}`}
                                        disabled={pending !== null}
                                        onClick={() => requestStatusChange(withAsaasWarning(action, sub))}
                                    >
                                        {pending === action.status ? 'Aguarde…' : action.label}
                                    </button>
                                ))}
                                {!freeDaysBlockedReason(sub) && (
                                    <button
                                        type="button"
                                        className="admin-action-btn admin-action-btn--free-days"
                                        disabled={pending !== null}
                                        onClick={() => setChoosingFreeDays(true)}
                                    >
                                        Dar dias grátis
                                    </button>
                                )}
                            </div>
                            {freeDaysBlockedReason(sub) && (
                                <p className="admin-muted">Dias grátis indisponíveis. {freeDaysBlockedReason(sub)}</p>
                            )}
                        </>
                    ) : (
                        <p className="admin-muted">Sem assinatura cadastrada.</p>
                    )}
                </section>
            </div>

            <BookingPhotos slug={barbershop.slug} photos={barbershop.booking_page_images ?? []} onRemove={handleRemovePhoto} />

            <section className="admin-panel" aria-labelledby="events-heading">
                <h2 id="events-heading" className="admin-panel__heading">
                    Histórico de eventos de cobrança
                    <span className="admin-panel__count">{events.length}</span>
                </h2>
                {events.length === 0 ? (
                    <p className="admin-muted">Nenhum evento registrado.</p>
                ) : (
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>Evento</th>
                                <th>Pagamento Asaas</th>
                                <th>Data</th>
                            </tr>
                        </thead>
                        <tbody>
                            {events.map((evt) => (
                                <tr key={evt.id}>
                                    <td>{evt.event}</td>
                                    <td className="admin-table__slug">{evt.asaas_payment_id ?? '—'}</td>
                                    <td className="admin-table__date">{formatTimestampDate(evt.created_at)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </section>

            {choosingFreeDays && sub && (
                <FreeDaysDialog
                    subscription={sub}
                    pending={pending === FREE_DAYS_PENDING}
                    onConfirm={handleGrantFreeDays}
                    onClose={() => setChoosingFreeDays(false)}
                />
            )}
            {confirming && (
                <ConfirmStatusDialog action={confirming} onConfirm={confirmStatusChange} onClose={() => setConfirming(null)} />
            )}
        </div>
    )
}
