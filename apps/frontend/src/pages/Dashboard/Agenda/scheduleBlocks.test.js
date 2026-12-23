import { describe, expect, it } from 'vitest'
import { blockListLabel, blockRangeLabel, blockStartDay, blocksOnDay, weekBlockLabel } from './scheduleBlocks.js'

// Fortaleza is UTC-3: 15:00Z = 12:00 local.
const lunch = { id: 'b1', starts_at: '2026-12-15T15:00:00.000Z', ends_at: '2026-12-15T16:00:00.000Z' }
const dayOff = { id: 'b2', starts_at: '2026-12-16T03:00:00.000Z', ends_at: '2026-12-17T03:00:00.000Z' }
const trip = { id: 'b3', starts_at: '2026-12-15T21:00:00.000Z', ends_at: '2026-12-18T15:00:00.000Z' }

describe('blocos da agenda', () => {
    it('descreve o intervalo do bloqueio no dia', () => {
        expect(blockRangeLabel(lunch, '2026-12-15')).toBe('12:00 – 13:00')
        expect(blockRangeLabel(dayOff, '2026-12-16')).toBe('Dia inteiro')
        expect(blockRangeLabel(trip, '2026-12-17')).toBe('Dia inteiro')
        expect(blockRangeLabel(trip, '2026-12-15')).toBe('15/12 18:00 – 18/12 12:00')
    })

    it('encontra os bloqueios que tocam o dia, sem vazar para o dia seguinte', () => {
        expect(blocksOnDay([lunch, dayOff, trip], '2026-12-15').map((block) => block.id)).toEqual(['b1', 'b3'])
        expect(blocksOnDay([lunch, dayOff, trip], '2026-12-16').map((block) => block.id)).toEqual(['b2', 'b3'])
        expect(blocksOnDay([dayOff], '2026-12-17')).toEqual([])
    })

    it('resume o bloqueio na visão semanal', () => {
        expect(weekBlockLabel(lunch, '2026-12-15')).toBe('Bloqueado 12:00')
        expect(weekBlockLabel(trip, '2026-12-16')).toBe('Bloqueado o dia todo')
        expect(weekBlockLabel(trip, '2026-12-18')).toBe('Bloqueado até 12:00')
    })

    it('mostra o dia inteiro na semana também quando o bloqueio vai de meia-noite a meia-noite', () => {
        expect(weekBlockLabel(dayOff, '2026-12-16')).toBe('Bloqueado o dia todo')
        // Ends exactly at midnight: the whole last day is closed too.
        const twoDays = { id: 'b4', starts_at: '2026-12-16T21:00:00.000Z', ends_at: '2026-12-18T03:00:00.000Z' }
        expect(weekBlockLabel(twoDays, '2026-12-16')).toBe('Bloqueado 18:00')
        expect(weekBlockLabel(twoDays, '2026-12-17')).toBe('Bloqueado o dia todo')
    })

    it('descreve o bloqueio na lista de bloqueios, agrupada pelo primeiro dia', () => {
        const vacation = { id: 'b4', starts_at: '2026-12-20T03:00:00.000Z', ends_at: '2026-12-23T03:00:00.000Z' }
        const untilMidnight = { id: 'b5', starts_at: '2026-12-15T21:00:00.000Z', ends_at: '2026-12-16T03:00:00.000Z' }
        expect(blockStartDay(trip)).toBe('2026-12-15')
        expect(blockListLabel(lunch)).toBe('12:00 – 13:00')
        expect(blockListLabel(dayOff)).toBe('Dia inteiro')
        expect(blockListLabel(vacation)).toBe('Dia inteiro até 22/12')
        expect(blockListLabel(trip)).toBe('15/12 18:00 – 18/12 12:00')
        expect(blockListLabel(untilMidnight)).toBe('18:00 – 00:00')
    })
})
