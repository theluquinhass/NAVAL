import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Dialog from '../../../components/ui/Dialog.jsx'
import { getBarbershop, updateBillingStatus } from '../../../services/adminApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { formatDateOnly, formatTimestampDate, subscriptionOf } from '../../../utils/billing.js'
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
        confirm: 'Cancelar a assinatura desta barbearia? O acesso ao painel e à página de agendamento será encerrado.',
    },
]

const STATUS_LABEL = {
    active: 'Ativa',
    pending: 'Pendente',
    past_due: 'Inadimplente',
    canceled: 'Cancelada',
    exempt: 'Isenta',
}

const STATUS_CLASS = {
    active: 'admin-badge--active',
    pending: 'admin-badge--pending',
    past_due: 'admin-badge--past-due',
    canceled: 'admin-badge--canceled',
    exempt: 'admin-badge--exempt',
}

function StatusBadge({ status }) {
    return (
        <span className={`admin-badge ${STATUS_CLASS[status] ?? ''}`}>
            {STATUS_LABEL[status] ?? status ?? '—'}
        </span>
    )
}

function InfoRow({ label, children }) {
    return (
        <div className="admin-info-row">
            <dt>{label}</dt>
            <dd>{children ?? '—'}</dd>
        </div>
    )
}

function ConfirmStatusDialog({ action, onConfirm, onClose }) {
    return (
        <Dialog title={`${action.label}?`} titleId="admin-confirm-status-title" onClose={onClose}>
            <p>{action.confirm}</p>
            <div className="ui-dialog__actions">
                <button className="ui-button ui-button--secondary" type="button" onClick={onClose}>Voltar</button>
                <button className="ui-button ui-button--danger" type="button" onClick={onConfirm}>{action.label}</button>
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
            const { barbershop: updated, events: updatedEvents } = await updateBillingStatus(id, status)
            setBarbershop(updated)
            setEvents(updatedEvents ?? [])
            setActionSuccess(`Status alterado para "${STATUS_LABEL[status]}".`)
        } catch (err) {
            setActionError(getErrorMessage(err, 'Não foi possível alterar o status.'))
        } finally {
            setPending(null)
        }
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
                                <InfoRow label="Tipo">{sub.billing_type ?? '—'}</InfoRow>
                                <InfoRow label="Fim do período">{formatDateOnly(sub.current_period_end)}</InfoRow>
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
                                        onClick={() => requestStatusChange(action)}
                                    >
                                        {pending === action.status ? 'Aguarde…' : action.label}
                                    </button>
                                ))}
                            </div>
                        </>
                    ) : (
                        <p className="admin-muted">Sem assinatura cadastrada.</p>
                    )}
                </section>
            </div>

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

            {confirming && (
                <ConfirmStatusDialog action={confirming} onConfirm={confirmStatusChange} onClose={() => setConfirming(null)} />
            )}
        </div>
    )
}
