import { describe, expect, it } from 'vitest'
import { CUSTOMER_COLUMNS, toCsv } from './dataExport.js'

describe('toCsv', () => {
    it('usa ponto e vírgula, BOM e escapa aspas, quebras e separadores', () => {
        const csv = toCsv([{ name: 'Ana "Aninha"; Souza', phone: '84999991234' }], [
            { key: 'name', label: 'Nome' },
            { key: 'phone', label: 'Telefone' }
        ])
        expect(csv.charCodeAt(0)).toBe(0xFEFF)
        expect(csv.slice(1)).toBe('Nome;Telefone\r\n"Ana ""Aninha""; Souza";84999991234\r\n')
    })

    it('neutraliza células que a planilha rodaria como fórmula', () => {
        const csv = toCsv([{ name: '=HYPERLINK("http://x")', phone: null }], [
            { key: 'name', label: 'Nome' },
            { key: 'phone', label: 'Telefone' }
        ])
        expect(csv).toContain(`"'=HYPERLINK(""http://x"")";`)
    })

    it('exporta a recusa de avisos junto com o cliente', () => {
        const keys = CUSTOMER_COLUMNS.map((column) => column.key)
        expect(keys).toEqual(expect.arrayContaining(['name', 'phone', 'reminders_opt_out', 'reminders_opt_out_at']))
    })
})
