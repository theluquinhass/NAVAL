import Icon from '../../../components/ui/Icon.jsx'
import { formatTime } from './agendaDateTime.js'
import { blockRangeLabel } from './scheduleBlocks.js'

export default function ScheduleBlockList({ blocks, day, busyId, onRemove }) {
    if (blocks.length === 0) return null
    return (
        <ul className="agenda-blocks" aria-label="Horários bloqueados">
            {blocks.map((block) => {
                const range = blockRangeLabel(block, day)
                const label = range === 'Dia inteiro' ? 'Remover bloqueio do dia inteiro' : `Remover bloqueio das ${formatTime(block.starts_at)}`
                return (
                    <li className="agenda-blocks__item" key={block.id}>
                        <Icon name="clock" />
                        <div className="agenda-blocks__text">
                            <strong>Bloqueado</strong>
                            <span>{range}</span>
                            {block.reason && <span className="agenda-blocks__reason">{block.reason}</span>}
                        </div>
                        <button type="button" className="ui-button ui-button--ghost dashboard-agenda__action" disabled={busyId === block.id} aria-label={label} onClick={() => onRemove(block)}>
                            Remover
                        </button>
                    </li>
                )
            })}
        </ul>
    )
}
