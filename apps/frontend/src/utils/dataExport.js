// Turns the account export into files the owner can open (LGPD, art. 18, V).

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
 * @param {{ key: string, label: string }[]} columns
 */
export function toCsv(rows, columns) {
    const header = columns.map((column) => csvCell(column.label)).join(';')
    const lines = rows.map((row) => columns.map((column) => csvCell(row[column.key])).join(';'))
    return `${BOM}${[header, ...lines].join('\r\n')}\r\n`
}

export const CUSTOMER_COLUMNS = [
    { key: 'name', label: 'Nome' },
    { key: 'phone', label: 'Telefone' },
    { key: 'created_at', label: 'Cadastrado em' },
    { key: 'reminders_opt_out', label: 'Não quer avisos' },
    { key: 'reminders_opt_out_at', label: 'Pediu para parar em' }
]

export const APPOINTMENT_COLUMNS = [
    { key: 'starts_at', label: 'Início' },
    { key: 'ends_at', label: 'Fim' },
    { key: 'customer_name', label: 'Cliente' },
    { key: 'customer_phone', label: 'Telefone' },
    { key: 'status', label: 'Status' },
    { key: 'service_id', label: 'Serviço (id)' }
]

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
