import { formatMoney, moneyToCents } from '../../../utils/dashboard.js'

// tone="balance" colors by sign: a loss must never look like a gain.
function resolveTone(tone, value) {
    if (tone !== 'balance') return tone
    const cents = moneyToCents(value)
    if (cents < 0) return 'danger'
    return cents > 0 ? 'success' : undefined
}

export default function Metric({ label, value, detail, tone }) {
    const resolvedTone = resolveTone(tone, value)
    return (
        <article className={`finance-metric${resolvedTone ? ` finance-metric--${resolvedTone}` : ''}`}>
            <span className="finance-metric__label">{label}</span>
            <strong className="finance-metric__value">{formatMoney(value)}</strong>
            {detail && <span className="finance-metric__detail">{detail}</span>}
        </article>
    )
}
