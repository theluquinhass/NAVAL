import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/ui/Icon.jsx'
import { listCustomers } from '../../services/customersApi.js'

const MAX_NAMES = 3
export const DUE_CUSTOMERS_PATH = '/dashboard/customers?filtro=chamar'

// On a day with no one left in the agenda, the most useful action is calling
// back customers who are past their return time. A failed lookup shows nothing:
// the home page still works without it.
export default function DueCustomersHint() {
    const [due, setDue] = useState(null)

    useEffect(() => {
        let active = true
        listCustomers('', { returnStatus: 'due' })
            .then((result) => { if (active) setDue(result) })
            .catch(() => { if (active) setDue(null) })
        return () => { active = false }
    }, [])

    const count = due?.dueCount ?? 0
    if (count === 0) return null
    const title = count === 1 ? '1 cliente passou do tempo de voltar' : `${count} clientes passaram do tempo de voltar`

    return (
        <div className="dashboard-due">
            <p className="dashboard-due__title">{title}</p>
            <ul className="dashboard-due__list">
                {due.customers.slice(0, MAX_NAMES).map((customer) => (
                    <li key={customer.id}>
                        <strong>{customer.name}</strong>
                        {Number.isFinite(customer.daysSinceVisit) && <span>há {customer.daysSinceVisit} dias</span>}
                    </li>
                ))}
            </ul>
            <Link className="ui-button ui-button--secondary" to={DUE_CUSTOMERS_PATH}><Icon name="whatsapp" />Chamar de volta</Link>
        </div>
    )
}
