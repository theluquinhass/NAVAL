import { describe, expect, it } from 'vitest'
import { billingSummary, canCancel, documentDigits, formatCpfCnpj, formatDateOnly, isPlausibleDocument } from './billing.js'

describe('formatDateOnly', () => {
    it('formata datas sem depender do fuso da máquina', () => {
        expect(formatDateOnly('2026-12-29')).toBe('29/12/2026')
        expect(formatDateOnly(null)).toBe('')
    })
})

describe('billingSummary', () => {
    it('ativa mostra a próxima cobrança', () => {
        expect(billingSummary({ status: 'active', hasAccess: true, currentPeriodEnd: '2026-12-29' }))
            .toEqual({ label: 'Ativa', tone: 'success', detail: 'Próxima cobrança em 29/12/2026.' })
    })

    it('em atraso mostra até quando o painel continua liberado', () => {
        expect(billingSummary({ status: 'past_due', hasAccess: true, graceEndsOn: '2026-12-06' }).detail)
            .toBe('Pague até 06/12/2026 para o painel não ser bloqueado.')
    })

    it('cancelada diferencia acesso restante de acesso encerrado', () => {
        expect(billingSummary({ status: 'canceled', hasAccess: true, currentPeriodEnd: '2026-12-29' }).detail)
            .toBe('Você não será mais cobrado. O acesso termina em 29/12/2026.')
        expect(billingSummary({ status: 'canceled', hasAccess: false, currentPeriodEnd: '2026-11-01' }).detail)
            .toBe('O plano foi cancelado e o acesso terminou.')
    })

    it('cancelada com cartão em confirmação avisa a data da primeira cobrança', () => {
        const summary = billingSummary({ status: 'canceled', hasAccess: true, currentPeriodEnd: '2026-12-29', cardPending: true })
        expect(summary.label).toBe('Cartão em confirmação')
        expect(summary.detail).toBe('Estamos confirmando seu cartão com o Asaas. Nada é cobrado agora: a primeira cobrança será em 29/12/2026.')
        // Paid period over: an abandoned checkout must not promise a past date.
        expect(billingSummary({ status: 'canceled', hasAccess: false, currentPeriodEnd: '2026-11-01', cardPending: true }).detail)
            .toBe('O plano foi cancelado e o acesso terminou.')
    })

    it('pendente e isenta têm textos próprios', () => {
        expect(billingSummary({ status: 'pending', hasAccess: false }).label).toBe('Aguardando pagamento')
        expect(billingSummary({ status: 'exempt', hasAccess: true }).detail).toBe('Sua conta não paga mensalidade.')
    })

    it('atraso já fora da tolerância aparece como bloqueada', () => {
        expect(billingSummary({ status: 'past_due', hasAccess: false, graceEndsOn: '2026-11-01' }))
            .toMatchObject({ label: 'Bloqueada', tone: 'danger' })
    })
})

describe('canCancel', () => {
    it('só permite cancelar assinatura ativa ou em atraso', () => {
        expect(canCancel({ status: 'active' })).toBe(true)
        expect(canCancel({ status: 'past_due' })).toBe(true)
        expect(canCancel({ status: 'canceled' })).toBe(false)
        expect(canCancel({ status: 'exempt' })).toBe(false)
        expect(canCancel(null)).toBe(false)
    })
})

describe('CPF/CNPJ', () => {
    it('aplica a máscara de CPF ou CNPJ conforme a quantidade de dígitos', () => {
        expect(formatCpfCnpj('52998224725')).toBe('529.982.247-25')
        expect(formatCpfCnpj('5299822')).toBe('529.982.2')
        expect(formatCpfCnpj('11222333000181')).toBe('11.222.333/0001-81')
        expect(formatCpfCnpj('abc529')).toBe('529')
    })

    it('aceita só 11 ou 14 dígitos (o servidor confere os verificadores)', () => {
        expect(documentDigits('529.982.247-25')).toBe('52998224725')
        expect(isPlausibleDocument('529.982.247-25')).toBe(true)
        expect(isPlausibleDocument('11.222.333/0001-81')).toBe(true)
        expect(isPlausibleDocument('529.982')).toBe(false)
    })
})
