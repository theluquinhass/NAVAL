import { describe, expect, it } from 'vitest'
import { APPOINTMENT_COLUMNS, CUSTOMER_COLUMNS, appointmentRows, toCsv } from './dataExport.js'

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

describe('planilha de agendamentos', () => {
    const appointment = {
        starts_at: '2026-12-28T12:00:00+00:00',
        ends_at: '2026-12-28T12:30:00+00:00',
        customer_name: 'Ana',
        customer_phone: '84999991234',
        status: 'no_show',
        service_id: 'service-1'
    }
    const lines = (data) => toCsv(appointmentRows(data), APPOINTMENT_COLUMNS).slice(1).trimEnd().split('\r\n')

    it('mostra horário de Fortaleza, status em português e nome do serviço', () => {
        expect(lines({ appointments: [appointment], services: [{ id: 'service-1', name: 'Corte' }] })).toEqual([
            'Início;Fim;Cliente;Telefone;Status;Serviço',
            '28/12/2026 09:00;28/12/2026 09:30;Ana;84999991234;Faltou;Corte'
        ])
    })

    it('usa o dia de Fortaleza quando em UTC já é o dia seguinte', () => {
        const late = { ...appointment, starts_at: '2026-12-29T00:30:00+00:00', ends_at: '2026-12-29T03:00:00+00:00' }
        expect(lines({ appointments: [late] })[1]).toMatch(/^28\/12\/2026 21:30;29\/12\/2026 00:00;/)
    })

    it('mantém o valor original quando não conhece o status ou o serviço', () => {
        expect(lines({ appointments: [{ ...appointment, status: 'novo' }], services: [] })[1]).toMatch(/;novo;service-1$/)
    })

    it('aceita uma exportação sem agendamentos', () => {
        expect(lines({})).toHaveLength(1)
    })
})

describe('planilha de clientes', () => {
    it('mostra datas de Fortaleza e sim ou não, e deixa vazio o que não existe', () => {
        const csv = toCsv([
            { name: 'Ana', phone: '1', created_at: '2026-12-28T12:00:00+00:00', reminders_opt_out: true, reminders_opt_out_at: '2026-12-28T13:05:00+00:00' },
            { name: 'Bia', phone: '2', created_at: '2026-12-28T12:00:00+00:00', reminders_opt_out: false, reminders_opt_out_at: null }
        ], CUSTOMER_COLUMNS)
        expect(csv).toContain('Ana;1;28/12/2026 09:00;Sim;28/12/2026 10:05\r\n')
        expect(csv).toContain('Bia;2;28/12/2026 09:00;Não;\r\n')
    })
})
