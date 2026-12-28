// Turns the account export into files the owner can open (LGPD, art. 18, V).

import { fortalezaInputValue } from './dashboard.js'

const BOM = '\uFEFF'

// Spreadsheets run cells that start with these as formulas (CSV injection).
const FORMULA_START = /^[=+\-@\t\r]/

function csvCell(value) {
    if (value === null || value === undefined) return ''
    let text = typeof value === 'object' ? JSON.stringify(value) : String(value)
    if (FORMULA_START.test(text)) text = `'${text}`
    return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * CSV with ";" (what Excel in pt-BR expects) and a BOM so accents open right.
 * @param {Record<string, unknown>[]} rows
 * @param {{ key: string, label: string, format?: (value: unknown) => unknown }[]} columns
 */
export function toCsv(rows, columns) {
    const header = columns.map((column) => csvCell(column.label)).join(';')
    const lines = rows.map((row) => columns.map((column) => {
        const value = row[column.key]
        return csvCell(column.format ? column.format(value) : value)
    }).join(';'))
    return `${BOM}${[header, ...lines].join('\r\n')}\r\n`
}

const STATUS_LABELS = { confirmed: 'Confirmado', cancelled: 'Cancelado', no_show: 'Faltou' }

// The export comes in UTC. "28/12/2026 09:00" opens as a date in Excel pt-BR.
function formatDate(value) {
    if (!value) return ''
    const [date, time] = fortalezaInputValue(value).split('T')
    return `${date.split('-').reverse().join('/')} ${time}`
}

function formatYesNo(value) {
    return value ? 'Sim' : 'Não'
}

export const CUSTOMER_COLUMNS = [
    { key: 'name', label: 'Nome' },
    { key: 'phone', label: 'Telefone' },
    { key: 'created_at', label: 'Cadastrado em', format: formatDate },
    { key: 'reminders_opt_out', label: 'Não quer avisos', format: formatYesNo },
    { key: 'reminders_opt_out_at', label: 'Pediu para parar em', format: formatDate }
]

export const APPOINTMENT_COLUMNS = [
    { key: 'starts_at', label: 'Início', format: formatDate },
    { key: 'ends_at', label: 'Fim', format: formatDate },
    { key: 'customer_name', label: 'Cliente' },
    { key: 'customer_phone', label: 'Telefone' },
    { key: 'status', label: 'Status', format: (status) => STATUS_LABELS[status] ?? status },
    { key: 'service_name', label: 'Serviço' }
]

// Appointments only carry the service id; the name is in the same export.
export function appointmentRows(data) {
    const serviceNames = new Map((data.services ?? []).map((service) => [service.id, service.name]))
    return (data.appointments ?? []).map((appointment) => ({
        ...appointment,
        service_name: serviceNames.get(appointment.service_id) ?? appointment.service_id
    }))
}

export function downloadFile(fileName, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }))
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
