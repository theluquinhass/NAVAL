import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listBarbershops } from '../../../services/adminApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { formatTimestampDate, subscriptionOf } from '../../../utils/billing.js'
import '../admin.css'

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

export default function AdminBarbershops() {
    const [barbershops, setBarbershops] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    useEffect(() => {
        let active = true
        listBarbershops()
            .then((data) => { if (active) { setBarbershops(data); setError('') } })
            .catch((err) => { if (active) setError(getErrorMessage(err, 'Não foi possível carregar as barbearias.')) })
            .finally(() => { if (active) setLoading(false) })
        return () => { active = false }
    }, [])

    return (
        <div className="admin-page">
            <header className="admin-page__header">
                <h1>Barbearias</h1>
                <p>{loading ? 'Carregando…' : `${barbershops.length} cadastradas`}</p>
            </header>

            {error && <p className="admin-feedback admin-feedback--error" role="alert">{error}</p>}

            {!loading && !error && (
                <div className="admin-panel">
                    <table className="admin-table">
                        <thead>
                            <tr>
                                <th>Nome</th>
                                <th>Slug</th>
                                <th>Assinatura</th>
                                <th>Cadastro</th>
                                <th aria-label="Ações"></th>
                            </tr>
                        </thead>
                        <tbody>
                            {barbershops.length === 0 && (
                                <tr>
                                    <td colSpan="5" className="admin-table__empty">Nenhuma barbearia cadastrada.</td>
                                </tr>
                            )}
                            {barbershops.map((shop) => {
                                const sub = subscriptionOf(shop)
                                return (
                                    <tr key={shop.id}>
                                        <td className="admin-table__name">{shop.name}</td>
                                        <td className="admin-table__slug">{shop.slug}</td>
                                        <td><StatusBadge status={sub?.status} /></td>
                                        <td className="admin-table__date">{formatTimestampDate(shop.created_at)}</td>
                                        <td>
                                            <Link
                                                to={`/admin/barbershops/${shop.id}`}
                                                className="admin-link"
                                            >
                                                Ver
                                            </Link>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    )
}
