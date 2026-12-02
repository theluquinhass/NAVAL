import { STATUS_CLASS, STATUS_LABEL } from './adminStatus.js'

export default function StatusBadge({ status }) {
    return (
        <span className={`admin-badge ${STATUS_CLASS[status] ?? ''}`}>
            {STATUS_LABEL[status] ?? status ?? '—'}
        </span>
    )
}
