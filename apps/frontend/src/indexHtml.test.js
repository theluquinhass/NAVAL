// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PLAN, planOf } from './utils/billing.js'

// index.html is all that link previews (WhatsApp) and non-JS crawlers see.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

function metaContent(attribute, name) {
    const match = new RegExp(`<meta ${attribute}="${name}" content="([^"]*)"`).exec(html)
    return match?.[1] ?? ''
}

describe('index.html para prévias de link e buscadores', () => {
    const monthlyPrice = `R$ ${Number(planOf(DEFAULT_PLAN).price)}/mês`

    it.each([
        ['name', 'description'],
        ['property', 'og:description']
    ])('%s=%s mostra o preço mensal atual, sem fidelidade e o teste grátis', (attribute, name) => {
        const content = metaContent(attribute, name)
        expect(content).toContain(monthlyPrice)
        expect(content).toContain('sem fidelidade')
        expect(content).toContain('30 dias grátis')
    })
})
