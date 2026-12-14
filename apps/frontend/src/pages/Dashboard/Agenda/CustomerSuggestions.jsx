import { useEffect, useState } from 'react'
import { useLatestRequest } from '../../../hooks/useLatestRequest.js'
import { listCustomers } from '../../../services/customersApi.js'

const MIN_QUERY_LENGTH = 2
const SEARCH_DELAY_MS = 250
const MAX_SUGGESTIONS = 5

// Registered customers matching the typed name; one tap fills name and phone.
// A convenience only: a failed search shows nothing and the owner keeps typing.
export default function CustomerSuggestions({ query, onPick }) {
    const term = query.trim()
    const [found, setFound] = useState({ term: '', customers: [] })
    const beginRequest = useLatestRequest()

    useEffect(() => {
        if (term.length < MIN_QUERY_LENGTH) return undefined
        const timer = setTimeout(() => {
            const isCurrent = beginRequest()
            listCustomers(term)
                .then(({ customers }) => {
                    if (isCurrent()) setFound({ term, customers: (customers ?? []).slice(0, MAX_SUGGESTIONS) })
                })
                .catch(() => {
                    if (isCurrent()) setFound({ term, customers: [] })
                })
        }, SEARCH_DELAY_MS)
        return () => clearTimeout(timer)
    }, [term, beginRequest])

    const customers = found.term === term && term.length >= MIN_QUERY_LENGTH ? found.customers : []
    if (customers.length === 0) return null

    return (
        <div className="agenda-suggestions">
            <p className="agenda-suggestions__title" id="agenda-suggestions-title">Clientes cadastrados</p>
            <ul aria-labelledby="agenda-suggestions-title">
                {customers.map((customer) => (
                    <li key={customer.id}>
                        <button type="button" className="agenda-suggestions__option" aria-label={`Usar ${customer.name}, ${customer.phone}`} onClick={() => onPick(customer)}>
                            <strong>{customer.name}</strong>
                            <span>{customer.phone}</span>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    )
}
