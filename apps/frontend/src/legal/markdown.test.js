import { describe, expect, it } from 'vitest'
import { parseBlocks, parseInline } from './markdown.js'
import { fillTokens, isProviderComplete, legalTokens } from './entity.js'

describe('parseInline', () => {
    it('reconhece negrito, links seguros e marcadores de preenchimento', () => {
        expect(parseInline('Leia os **Termos** em [aqui](/termos). CPF: [PREENCHER: CPF].')).toEqual([
            { type: 'text', text: 'Leia os ' },
            { type: 'strong', text: 'Termos' },
            { type: 'text', text: ' em ' },
            { type: 'link', text: 'aqui', href: '/termos' },
            { type: 'text', text: '. CPF: ' },
            { type: 'placeholder', text: '[PREENCHER: CPF]' },
            { type: 'text', text: '.' }
        ])
    })

    it('não cria link para esquemas perigosos', () => {
        expect(parseInline('[clique](javascript:alert(1))')[0]).toEqual({ type: 'text', text: 'clique' })
    })
})

describe('parseBlocks', () => {
    it('separa títulos, parágrafos, listas, notas e tabelas', () => {
        const blocks = parseBlocks([
            '# Termos de Uso',
            '',
            'Primeira linha',
            'continua aqui.',
            '',
            '- um',
            '- dois',
            '',
            '> **Atenção:** renovação automática.',
            '',
            '| Fornecedor | País |',
            '|---|---|',
            '| Asaas | Brasil |'
        ].join('\n'))

        expect(blocks).toEqual([
            { type: 'heading', level: 1, text: 'Termos de Uso', id: 'termos-de-uso' },
            { type: 'paragraph', text: 'Primeira linha continua aqui.' },
            { type: 'list', ordered: false, items: ['um', 'dois'] },
            { type: 'note', paragraphs: ['**Atenção:** renovação automática.'] },
            { type: 'table', header: ['Fornecedor', 'País'], rows: [['Asaas', 'Brasil']] }
        ])
    })
})

describe('dados do fornecedor', () => {
    it('marca para preencher o que falta e não mostra identificação incompleta', () => {
        const tokens = legalTokens({ name: 'Fulano', document: null, address: null, email: 'a@b.com', privacyEmail: null })
        expect(fillTokens('{{fornecedor.nome}}, CPF {{fornecedor.documento}}, {{fornecedor.emailPrivacidade}}', tokens))
            .toBe('Fulano, CPF [PREENCHER: CPF do responsável (ou CNPJ)], a@b.com')
        expect(isProviderComplete({ name: 'Fulano', document: '1', address: null, email: 'a@b.com' })).toBe(false)
        expect(isProviderComplete({ name: 'Fulano', document: '1', address: 'Rua', email: 'a@b.com' })).toBe(true)
    })
})
