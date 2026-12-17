import { readFileSync } from 'node:fs'
import process from 'node:process'
import { expect, it } from 'vitest'

// Facebook, Telegram and others obey robots.txt when they fetch the photo of a
// link preview (/api/booking/<slug>/images/cover).
it('robots.txt libera as fotos da prévia do link e mantém o resto da API fechado', () => {
    const rules = readFileSync(`${process.cwd()}/public/robots.txt`, 'utf8').split('\n')
        .map((line) => /^(Allow|Disallow):\s*(\S+)/.exec(line)).filter(Boolean)
        .map(([, type, path]) => ({ allowed: type === 'Allow', path }))
    const isAllowed = (url) => rules.filter(({ path }) => url.startsWith(path))
        .sort((a, b) => b.path.length - a.path.length)[0].allowed
    expect(isAllowed('/api/booking/barbearia/images/cover')).toBe(true)
    expect(isAllowed('/api/customers')).toBe(false)
    // Simple robots use the first rule that matches.
    expect(rules.findIndex(({ path }) => path === '/api/booking/')).toBeLessThan(rules.findIndex(({ path }) => path === '/api/'))
})
