import { describe, expect, it } from 'vitest'
import {
    CUSTOM_TEMPLATE_ID,
    REMINDER_FIELDS,
    ensureLink,
    insertField,
    matchPreset,
    presetTemplates,
    unknownField
} from './reminderTemplates.js'

const DEFAULT = 'Oi, {nome}! Aqui é {negocio}. Já faz {dias} dias. Agende: {link}.'

describe('presetTemplates', () => {
    it('usa a mensagem padrão do servidor como primeiro modelo', () => {
        const presets = presetTemplates(DEFAULT)
        expect(presets[0]).toMatchObject({ id: 'amigavel', template: DEFAULT })
        expect(presets.map((preset) => preset.id)).not.toContain(CUSTOM_TEMPLATE_ID)
    })

    it('todo modelo pronto tem o link de agendamento e só campos conhecidos', () => {
        for (const preset of presetTemplates(DEFAULT)) {
            expect(preset.template).toContain('{link}')
            expect(unknownField(preset.template)).toBeNull()
        }
    })
})

describe('matchPreset', () => {
    const presets = presetTemplates(DEFAULT)

    it('reconhece um modelo pronto, ignorando espaços nas pontas', () => {
        expect(matchPreset(`  ${presets[1].template} `, presets)).toBe(presets[1].id)
    })

    it('trata texto que não bate com nenhum modelo como personalizado', () => {
        expect(matchPreset('Volte logo: {link}', presets)).toBe(CUSTOM_TEMPLATE_ID)
    })
})

describe('insertField', () => {
    it('insere o campo no cursor e devolve a nova posição', () => {
        expect(insertField('Oi, !', 4, 4, 'nome')).toEqual({ text: 'Oi, {nome}!', cursor: 10 })
    })

    it('substitui o texto selecionado', () => {
        expect(insertField('Oi, fulano!', 4, 10, 'nome')).toEqual({ text: 'Oi, {nome}!', cursor: 10 })
    })

    it('separa com espaço quando encosta em uma palavra', () => {
        expect(insertField('Agende aqui:', 12, 12, 'link')).toEqual({ text: 'Agende aqui: {link}', cursor: 19 })
    })

    it('oferece um botão para cada campo com nome em português', () => {
        expect(REMINDER_FIELDS.map((field) => field.key)).toEqual(['nome', 'negocio', 'dias', 'link'])
        expect(REMINDER_FIELDS.find((field) => field.key === 'link').label).toBe('Link de agendamento')
    })
})

describe('ensureLink', () => {
    it('mantém a mensagem que já tem o link', () => {
        expect(ensureLink(' Volte: {link} ')).toBe('Volte: {link}')
    })

    it('adiciona o link no final quando o barbeiro esquece', () => {
        expect(ensureLink('Oi, {nome}! Volte logo.')).toBe('Oi, {nome}! Volte logo. Agende aqui: {link}')
    })
})

describe('unknownField', () => {
    it('aponta um campo entre chaves que não existe', () => {
        expect(unknownField('Oi, {cliente}! {link}')).toBe('{cliente}')
    })

    it('aceita mensagens só com campos conhecidos', () => {
        expect(unknownField(DEFAULT)).toBeNull()
    })
})

describe('opt-out notice', () => {
    it('always closes the sent message with the fixed notice', async () => {
        const { DEFAULT_OPT_OUT_NOTICE, withOptOutNotice } = await import('./reminderTemplates.js')
        expect(withOptOutNotice('  Oi, Ana!  ')).toBe(`Oi, Ana!\n\n${DEFAULT_OPT_OUT_NOTICE}`)
        expect(withOptOutNotice('Oi', 'Responda SAIR.')).toBe('Oi\n\nResponda SAIR.')
    })

    it('ready-made templates leave the notice out, so it is never duplicated', async () => {
        const { DEFAULT_OPT_OUT_NOTICE, presetTemplates } = await import('./reminderTemplates.js')
        for (const preset of presetTemplates('Oi {link}')) {
            expect(preset.template).not.toContain(DEFAULT_OPT_OUT_NOTICE)
        }
    })
})
