// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addDays, fortalezaToday } from '../../../utils/dashboard.js'

vi.mock('../../../services/scheduleBlocksApi.js', () => ({
    listScheduleBlocks: vi.fn(),
    createScheduleBlock: vi.fn(),
    deleteScheduleBlock: vi.fn()
}))

// The calendar widget is covered by e2e; here a plain field sets the day.
vi.mock('../../../components/DatePicker.jsx', () => ({
    default: ({ id, ariaLabel, value, onChange }) => (
        <input id={id} aria-label={ariaLabel} value={value} onChange={(event) => onChange(event.target.value)} />
    )
}))

const blocksApi = await import('../../../services/scheduleBlocksApi.js')
const { default: BlockDialog } = await import('./BlockDialog.jsx')

const today = fortalezaToday()
const LUNCH = { id: 'b1', starts_at: `${today}T15:00:00.000Z`, ends_at: `${today}T16:00:00.000Z`, reason: 'Almoço' }

afterEach(() => {
    vi.clearAllMocks()
})

function renderDialog() {
    const onCreated = vi.fn()
    const onClose = vi.fn()
    render(<BlockDialog initialDate={today} today={today} onClose={onClose} onCreated={onCreated} />)
    return { dialog: screen.getByRole('dialog', { name: 'Bloquear horário' }), onCreated, onClose }
}

async function submit(dialog) {
    await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Bloquear' })) })
}

describe('formulário de bloqueio de horário', () => {
    it('bloqueia um intervalo do dia com motivo', async () => {
        blocksApi.createScheduleBlock.mockResolvedValue(LUNCH)
        const { dialog, onCreated } = renderDialog()

        fireEvent.change(within(dialog).getByLabelText('De'), { target: { value: '12:00' } })
        fireEvent.change(within(dialog).getByLabelText('Até'), { target: { value: '13:00' } })
        fireEvent.change(within(dialog).getByLabelText('Motivo (opcional)'), { target: { value: 'Almoço' } })
        await submit(dialog)

        expect(blocksApi.createScheduleBlock).toHaveBeenCalledWith({
            startsAt: `${today}T12:00:00-03:00`,
            endsAt: `${today}T13:00:00-03:00`,
            reason: 'Almoço'
        })
        expect(onCreated).toHaveBeenCalledWith(LUNCH, today)
    })

    it('bloqueia o dia inteiro', async () => {
        blocksApi.createScheduleBlock.mockResolvedValue({ ...LUNCH, reason: null })
        const { dialog } = renderDialog()

        fireEvent.click(within(dialog).getByRole('radio', { name: 'Dia inteiro' }))
        expect(within(dialog).queryByLabelText('De')).toBeNull()
        await submit(dialog)

        expect(blocksApi.createScheduleBlock).toHaveBeenCalledWith({
            startsAt: `${today}T00:00:00-03:00`,
            endsAt: `${addDays(today, 1)}T00:00:00-03:00`,
            reason: null
        })
    })

    it('não envia quando o fim não é depois do início', async () => {
        const { dialog, onCreated } = renderDialog()

        fireEvent.change(within(dialog).getByLabelText('De'), { target: { value: '14:00' } })
        fireEvent.change(within(dialog).getByLabelText('Até'), { target: { value: '13:00' } })
        await submit(dialog)

        expect(within(dialog).getByText('O fim deve ser depois do início.')).toBeTruthy()
        expect(blocksApi.createScheduleBlock).not.toHaveBeenCalled()
        expect(onCreated).not.toHaveBeenCalled()
    })

    it('não aceita dia além dos próximos 12 meses (a página de bloqueios não mostraria)', async () => {
        const onCreated = vi.fn()
        render(<BlockDialog initialDate={addDays(today, 366)} today={today} onClose={vi.fn()} onCreated={onCreated} />)
        const dialog = screen.getByRole('dialog', { name: 'Bloquear horário' })
        fireEvent.click(within(dialog).getByRole('radio', { name: 'Dia inteiro' }))
        await submit(dialog)

        expect(within(dialog).getByText('Escolha um dia dentro dos próximos 12 meses.')).toBeTruthy()
        expect(blocksApi.createScheduleBlock).not.toHaveBeenCalled()
    })

    it('bloqueia até a meia-noite, fechando o resto do dia', async () => {
        blocksApi.createScheduleBlock.mockResolvedValue(LUNCH)
        const { dialog } = renderDialog()

        fireEvent.change(within(dialog).getByLabelText('De'), { target: { value: '18:00' } })
        fireEvent.change(within(dialog).getByLabelText('Até'), { target: { value: '00:00' } })
        await submit(dialog)

        expect(blocksApi.createScheduleBlock).toHaveBeenCalledWith({
            startsAt: `${today}T18:00:00-03:00`,
            endsAt: `${addDays(today, 1)}T00:00:00-03:00`,
            reason: null
        })
    })

    it('mostra a recusa do servidor quando já tem cliente no intervalo', async () => {
        const message = 'Já tem cliente marcado nesse intervalo. Cancele ou remarque o horário antes de bloquear.'
        blocksApi.createScheduleBlock.mockRejectedValue({ response: { status: 409, data: { error: message, code: 'BLOCK_CONFLICT' } } })
        const { dialog, onCreated } = renderDialog()

        fireEvent.change(within(dialog).getByLabelText('De'), { target: { value: '12:00' } })
        fireEvent.change(within(dialog).getByLabelText('Até'), { target: { value: '13:00' } })
        await submit(dialog)

        expect(within(dialog).getByRole('alert').textContent).toBe(message)
        expect(onCreated).not.toHaveBeenCalled()
    })

    describe('vários dias (férias)', () => {
        function chooseRange(dialog, first, last) {
            fireEvent.click(within(dialog).getByRole('radio', { name: 'Vários dias' }))
            fireEvent.change(within(dialog).getByLabelText('Primeiro dia do bloqueio'), { target: { value: first } })
            fireEvent.change(within(dialog).getByLabelText('Último dia do bloqueio'), { target: { value: last } })
        }

        it('fecha do primeiro ao último dia, inteiros, num bloqueio só', async () => {
            blocksApi.createScheduleBlock.mockResolvedValue(LUNCH)
            const { dialog, onCreated } = renderDialog()
            const first = addDays(today, 10)
            const last = addDays(today, 16)

            chooseRange(dialog, first, last)
            expect(within(dialog).queryByLabelText('De')).toBeNull()
            fireEvent.change(within(dialog).getByLabelText('Motivo (opcional)'), { target: { value: 'Férias' } })
            await submit(dialog)

            expect(blocksApi.createScheduleBlock).toHaveBeenCalledWith({
                startsAt: `${first}T00:00:00-03:00`,
                endsAt: `${addDays(last, 1)}T00:00:00-03:00`,
                reason: 'Férias'
            })
            expect(onCreated).toHaveBeenCalledWith(LUNCH, first)
        })

        it('aceita até 31 dias e recusa mais, sem enviar', async () => {
            blocksApi.createScheduleBlock.mockResolvedValue(LUNCH)
            const { dialog } = renderDialog()
            const first = addDays(today, 1)

            chooseRange(dialog, first, addDays(first, 31))
            await submit(dialog)
            expect(within(dialog).getByRole('alert').textContent).toContain('no máximo 31 dias')
            expect(blocksApi.createScheduleBlock).not.toHaveBeenCalled()

            fireEvent.change(within(dialog).getByLabelText('Último dia do bloqueio'), { target: { value: addDays(first, 30) } })
            await submit(dialog)
            expect(blocksApi.createScheduleBlock).toHaveBeenCalledWith(expect.objectContaining({
                startsAt: `${first}T00:00:00-03:00`,
                endsAt: `${addDays(first, 31)}T00:00:00-03:00`
            }))
        })

        it('recusa último dia antes do primeiro', async () => {
            const { dialog } = renderDialog()
            chooseRange(dialog, addDays(today, 5), addDays(today, 3))
            await submit(dialog)

            expect(within(dialog).getByRole('alert').textContent).toBe('O último dia deve ser igual ou depois do primeiro.')
            expect(blocksApi.createScheduleBlock).not.toHaveBeenCalled()
        })

        it('leva o último dia junto quando o primeiro passa dele', () => {
            const { dialog } = renderDialog()
            chooseRange(dialog, addDays(today, 2), addDays(today, 4))
            fireEvent.change(within(dialog).getByLabelText('Primeiro dia do bloqueio'), { target: { value: addDays(today, 9) } })

            expect(within(dialog).getByLabelText('Último dia do bloqueio').value).toBe(addDays(today, 9))
        })
    })
})
