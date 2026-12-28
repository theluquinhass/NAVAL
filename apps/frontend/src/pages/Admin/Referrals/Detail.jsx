import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getReferral } from '../../../services/adminApi.js'
import { formatBrl, formatTimestampDate, planOf } from '../../../utils/billing.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { referralUrl } from '../../../utils/referral.js'
import StatusBadge from '../StatusBadge.jsx'
import ReferralLinkActions from './ReferralLinkActions.jsx'
import '../admin.css'



function SignupRow({ signup }) {
    // The account was deleted: only the amount paid was kept.
    if (!signup.barbershop_id) {
        return (
            <tr>
                <td className="admin-muted">Conta excluída</td>
                <td>—</td>
                <td>—</td>
                <td>—</td>
                <td>—</td>
                <td className="admin-table__name">{formatBrl(signup.paid_total)}</td>
            </tr>
        )
    }
    // The plan column has a default: it means something only after a charge.
    const showPlan = Boolean(signup.last_payment_at)
    return (
        <tr>
            <td><Link to={`/admin/barbershops/${signup.barbershop_id}`} className="admin-link">{signup.name}</Link></td>
            <td className="admin-table__date">{formatTimestampDate(signup.signed_up_at)}</td>
            <td><StatusBadge status={signup.status} /></td>
            <td>{showPlan ? planOf(signup.plan).label : '—'}</td>
            <td className="admin-table__date">{formatTimestampDate(signup.last_payment_at) || '—'}</td>
            <td className="admin-table__name">{formatBrl(signup.paid_total)}</td>
        </tr>
    )
}

export default function AdminReferralDetail() {
    const { id } = useParams()
    return <ReferralDetail key={id} id={id} />
}

function ReferralDetail({ id }) {
    const [link, setLink] = useState(null)
    const [signups, setSignups] = useState([])
    const [error, setError] = useState('')

    useEffect(() => {
        let active = true
        getReferral(id)
            .then((data) => { if (active) { setLink(data.link); setSignups(data.signups) } })
            .catch((err) => { if (active) setError(getErrorMessage(err, 'Não foi possível carregar o link de indicação.')) })
        return () => { active = false }
    }, [id])

    return (
        <div className="admin-page">
            <Link to="/admin/referrals" className="admin-back">← Indicações</Link>
            {error && <p className="admin-feedback admin-feedback--error" role="alert">{error}</p>}
            {!link && !error && <p className="admin-page__loading" role="status">Carregando…</p>}
            {link && (
                <>
                    <header className="admin-page__header">
                        <h1>{link.name}</h1>
                        <p className="admin-page__slug">{referralUrl(link.code)}</p>
                        {!link.active && <p>Link desativado: novos cadastros por ele não contam.</p>}
                    </header>
                    <ReferralLinkActions link={link} onChange={setLink} />
                    <section className="admin-panel admin-table-scroll" aria-labelledby="referral-signups-heading">
                        <h2 id="referral-signups-heading" className="admin-panel__heading">
                            Barbearias que vieram por este link
                            <span className="admin-panel__count">{signups.length}</span>
                        </h2>
                        {signups.length === 0 ? <p className="admin-muted">Ninguém se cadastrou por este link ainda.</p> : (
                            <table className="admin-table">
                                <thead>
                                    <tr>
                                        <th>Barbearia</th>
                                        <th>Cadastro</th>
                                        <th>Assinatura</th>
                                        <th>Plano</th>
                                        <th>Último pagamento</th>
                                        <th>Total pago</th>
                                    </tr>
                                </thead>
                                <tbody>{signups.map((signup) => <SignupRow key={signup.id} signup={signup} />)}</tbody>
                            </table>
                        )}
                    </section>
                </>
            )}
        </div>
    )
}
