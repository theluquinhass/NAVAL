// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import FeedbackProvider from '../../../components/ui/FeedbackProvider.jsx'
import { addDays, fortalezaToday, toFortalezaIso } from '../../../utils/dashboard.js'
import { MAX_BLOCK_DAYS_AHEAD } from '../Agenda/BlockDialog.jsx'

vi.mock('../../../services/scheduleBlocksApi.js', () => ({
    listScheduleBlocks: vi.fn(),
    createScheduleBlock: vi.fn(),
    deleteScheduleBlock: vi.fn()
}))

const blocksApi = await import('../../../services/scheduleBlocksApi.js')
const { default: ScheduleBlocks } = await import('./index.jsx')

const today = fortalezaToday()
const tomorrow = addDays(today, 1)
// Fortaleza is UTC-3: 15:00Z = 12:00 local.
const LUNCH = { id: 'b1', starts_at: `${tomorrow}T15:00:00.000Z`, ends_at: `${tomorrow}T16:00:00.000Z`, reason: 'Almoço' }
const DAY_OFF = { id: 'b2', starts_at: `${addDays(today, 3)}T03:00:00.000Z`, ends_at: `${addDays(today, 4)}T03:00:00.000Z`, reason: null }

beforeEach(() => {
    blocksApi.listScheduleBlocks.mockResolvedValue([DAY_OFF, LUNCH])
})

afterEach(() => {
    vi.clearAllMocks()
})

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/dashboard/schedule-blocks']}>
            <FeedbackProvider>
                <ScheduleBlocks />
            </FeedbackProvider>
        </MemoryRouter>
    )
}

describe('página de bloqueios de horário', () => {
    it('lista os próximos bloqueios em ordem, agrupados por dia', async () => {
        renderPage()
        const items = await screen.findAllByRole('listitem')
        expect(items.map((item) => item.textContent)).toEqual([
            expect.stringContaining('12:00 – 13:00'),
            expect.stringContaining('Dia inteiro')
        ])
        expect(within(items[0]).getByText('Almoço')).toBeTruthy()
        expect(screen.getByText('2 bloqueios')).toBeTruthy()

        const [from, to] = blocksApi.listScheduleBlocks.mock.calls[0]
        const days = (Date.parse(to) - Date.parse(from)) / 86_400_000
        expect(days).toBeLessThanOrEqual(366)
        expect(Date.parse(from)).toBeLessThanOrEqual(Date.now())
    })

    it('consulta até o fim do último dia que o formulário aceita', async () => {
        renderPage()
        await screen.findAllByRole('listitem')
        const [, to] = blocksApi.listScheduleBlocks.mock.calls[0]
        // A block late in the last allowed day must fall inside the listed period.
        const lastDay = addDays(today, MAX_BLOCK_DAYS_AHEAD)
        const lateOnLastDay = Date.parse(toFortalezaIso(`${lastDay}T23:30`))
        expect(Date.parse(to)).toBeGreaterThan(lateOnLastDay)
    })

    it('mostra em Hoje o bloqueio que já começou (férias em andamento)', async () => {
        const vacation = { id: 'v1', starts_at: `${addDays(today, -2)}T03:00:00.000Z`, ends_at: `${addDays(today, 3)}T03:00:00.000Z`, reason: 'Férias' }
        blocksApi.listScheduleBlocks.mockResolvedValue([vacation])
        renderPage()
        const group = await screen.findByRole('region', { name: /^Hoje, / })
        expect(within(group).getByText('Férias')).toBeTruthy()
        expect(within(group).getByText(/^Dia inteiro até /)).toBeTruthy()
    })

    it('mostra o estado vazio quando não há bloqueios', async () => {
        blocksApi.listScheduleBlocks.mockResolvedValue([])
        renderPage()
        expect(await screen.findByText('Nenhum horário bloqueado')).toBeTruthy()
    })

    it('mostra o erro e tenta de novo', async () => {
        blocksApi.listScheduleBlocks.mockRejectedValueOnce({})
        renderPage()
        expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível carregar os bloqueios.')
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' })) })
        expect(await screen.findByText('Almoço')).toBeTruthy()
        expect(blocksApi.listScheduleBlocks).toHaveBeenCalledTimes(2)
    })

    it('cria um bloqueio pelo formulário da agenda e recarrega a lista', async () => {
        blocksApi.createScheduleBlock.mockResolvedValue(LUNCH)
        renderPage()
        await screen.findByText('Almoço')
        await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: 'Bloquear horário' })[0]) })
        const dialog = screen.getByRole('dialog', { name: 'Bloquear horário' })
        fireEvent.click(within(dialog).getByRole('radio', { name: 'Dia inteiro' }))
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Bloquear' })) })

        expect(blocksApi.createScheduleBlock).toHaveBeenCalledWith(expect.objectContaining({ startsAt: expect.any(String), endsAt: expect.any(String) }))
        expect(screen.queryByRole('dialog', { name: 'Bloquear horário' })).toBeNull()
        expect(blocksApi.listScheduleBlocks).toHaveBeenCalledTimes(2)
        expect(await screen.findByText('Horário bloqueado.')).toBeTruthy()
    })

    it('remove um bloqueio depois de confirmar', async () => {
        blocksApi.deleteScheduleBlock.mockResolvedValue()
        renderPage()
        await screen.findByText('Almoço')
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Remover bloqueio de .*, das 12:00/ })) })
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Remover bloqueio' })) })

        expect(blocksApi.deleteScheduleBlock).toHaveBeenCalledWith('b1')
        expect(screen.queryByText('Almoço')).toBeNull()
        expect(screen.getAllByRole('listitem')).toHaveLength(1)
    })
})
