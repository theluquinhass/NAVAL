// @vitest-environment node
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const root = new URL('../', import.meta.url)
const indexHtml = readFileSync(new URL('index.html', root), 'utf8')
const nginxConf = readFileSync(new URL('nginx.conf', root), 'utf8')
const policies = [...nginxConf.matchAll(/add_header Content-Security-Policy "([^"]+)"/g)].map((match) => match[1])
const csp = policies[0] ?? ''

describe('Content-Security-Policy do nginx', () => {
    it('usa a mesma política em todas as rotas do app', () => {
        expect(policies.length).toBeGreaterThan(0)
        expect(new Set(policies).size, 'as CSPs do nginx.conf divergiram').toBe(1)
    })

    it('libera exatamente os scripts inline do index.html (pelo hash)', () => {
        const inline = [...indexHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1])
        expect(inline.length).toBeGreaterThan(0)
        for (const script of inline) {
            const hash = `'sha256-${createHash('sha256').update(script).digest('base64')}'`
            expect(csp, 'atualize o hash em nginx.conf ao mudar o script inline').toContain(hash)
        }
    })

    it('não libera eval nem scripts inline arbitrários e bloqueia iframes', () => {
        const scriptSrc = csp.split(';').map((part) => part.trim()).find((part) => part.startsWith('script-src'))
        expect(scriptSrc).not.toMatch(/'unsafe-inline'|'unsafe-eval'/)
        expect(csp).toContain("frame-ancestors 'none'")
        expect(csp).toContain("object-src 'none'")
        expect(csp).toContain('https://*.supabase.co')
    })
})
