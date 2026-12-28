import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { listReferrals } from '../../../services/adminApi.js'
import { formatBrl } from '../../../utils/billing.js'
import { getErrorMessage, moneyToCents } from '../../../utils/dashboard.js'
import { referralUrl } from '../../../utils/referral.js'
import AdminTabs from '../AdminTabs.jsx'
import CreateReferralForm from './CreateReferralForm.jsx'
import ReferralLinkActions from './ReferralLinkActions.jsx'
import '../admin.css'

const NEW_LINK_TOTALS = { signups: 0, trial: 0, paying: 0, canceled: 0, other: 0, paid_total: '0' }

function sumOf(links, key) {
    return links.reduce((total, link) => total + link[key], 0)
}

function Summary({ links }) {
    const paidCents = links.reduce((total, link) => total + moneyToCents(link.paid_total), 0)
    const items = [
        ['Cadastros por indicação', sumOf(links, 'signups')],
        ['Pagando agora', sumOf(links, 'paying')],
        ['Total recebido', formatBrl(paidCents / 100)]
    ]
    return (
        <dl className="admin-summary">
            {items.map(([label, value]) => (
                <div key={label} className="admin-panel">
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                </div>
            ))}
        </dl>
    )
}

function LinkRow({ link, onChange }) {
    return (
        <tr>
            <td>
                <Link to={`/admin/referrals/${link.id}`} className="admin-link">{link.name}</Link>
                {!link.active && <span className="admin-badge admin-badge--canceled admin-referral-off">Desativado</span>}
                <span className="admin-table__slug admin-referral-url">{referralUrl(link.code)}</span>
            </td>
            <td>{link.signups}</td>
            <td>{link.trial}</td>
            <td>{link.paying}</td>
            <td>{link.canceled}</td>
            <td>{link.other}</td>
            <td className="admin-table__name">{formatBrl(link.paid_total)}</td>
            <td><ReferralLinkActions link={link} onChange={onChange} /></td>
        </tr>
    )
}

export default function AdminReferrals() {
    const [links, setLinks] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    useEffect(() => {
        let active = true
        listReferrals()
            .then((data) => { if (active) setLinks(data) })
            .catch((err) => { if (active) setError(getErrorMessage(err, 'Não foi possível carregar as indicações.')) })
            .finally(() => { if (active) setLoading(false) })
        return () => { active = false }
    }, [])

    function addLink(link) {
        setLinks((current) => [{ ...NEW_LINK_TOTALS, ...link }, ...current])
    }

    function updateLink(updated) {
        setLinks((current) => current.map((link) => (link.id === updated.id ? { ...link, ...updated } : link)))
    }

    return (
        <div className="admin-page">
            <AdminTabs />
            <header className="admin-page__header">
                <h1>Indicações</h1>
                <p>Crie um link para cada pessoa que indica o NAVAL e veja quem se cadastrou por ele.</p>
            </header>

            {loading && <p className="admin-page__loading" role="status">Carregando…</p>}
            {error && <p className="admin-feedback admin-feedback--error" role="alert">{error}</p>}

            {!loading && !error && (
                <>
                    <Summary links={links} />
                    <CreateReferralForm onCreated={addLink} />
                    <div className="admin-panel admin-table-scroll">
                        <table className="admin-table">
                            <thead>
                                <tr>
                                    <th>Link</th>
                                    <th>Cadastros</th>
                                    <th>Em teste</th>
                                    <th>Pagando</th>
                                    <th>Cancelados</th>
                                    <th>Outros</th>
                                    <th>Total recebido</th>
                                    <th aria-label="Ações"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {links.length === 0 && (
                                    <tr><td colSpan="8" className="admin-table__empty">Nenhum link criado ainda.</td></tr>
                                )}
                                {links.map((link) => <LinkRow key={link.id} link={link} onChange={updateLink} />)}
                            </tbody>
                        </table>
                    </div>
                    <p className="admin-muted">
                        Cadastro conta quando a barbearia é criada. “Cancelados” inclui contas excluídas. “Outros” são testes encerrados, pagamentos em atraso ou pendentes e barbearias isentas.
                        O total recebido é o valor cobrado, sem descontar as taxas do Asaas, e já sem as cobranças estornadas.
                    </p>
                </>
            )}
        </div>
    )
}
