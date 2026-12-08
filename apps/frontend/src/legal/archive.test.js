// @vitest-environment node
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import process from 'node:process'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { archivedSource, archivedVersions, indexArchive } from './archive.js'

const ARCHIVE_DIR = fileURLToPath(new URL('./versoes/', import.meta.url))
const SCRIPT = fileURLToPath(new URL('../../scripts/legal-snapshot.mjs', import.meta.url))
const BACKEND_LEGAL = fileURLToPath(new URL('../../../backend/src/config/legal.js', import.meta.url))

describe('versões arquivadas', () => {
    const fake = indexArchive({
        './versoes/terms-2026-12-15.md': '# Termos v1',
        './versoes/terms-2027-03-01.md': '# Termos v2',
        './versoes/privacy-2026-12-15.md': '# Política v1',
        './versoes/manifest.json': '{}'
    })

    it('lista as versões de cada documento, da mais nova para a mais antiga', () => {
        expect(archivedVersions('terms', fake)).toEqual(['2027-03-01', '2026-12-15'])
        expect(archivedVersions('booking-notice', fake)).toEqual([])
    })

    it('devolve o texto congelado só para datas válidas e existentes', () => {
        expect(archivedSource('terms', '2026-12-15', fake)).toBe('# Termos v1')
        expect(archivedSource('terms', '2026-12-16', fake)).toBeNull()
        expect(archivedSource('terms', '../privacy', fake)).toBeNull()
    })
})

describe('integridade do arquivo', () => {
    const manifest = JSON.parse(readFileSync(path.join(ARCHIVE_DIR, 'manifest.json'), 'utf8'))
    const files = readdirSync(ARCHIVE_DIR).filter((name) => name.endsWith('.md'))

    it('nenhuma versão publicada foi editada depois de arquivada', () => {
        expect(Object.keys(manifest).sort()).toEqual([...files].sort())
        for (const name of files) {
            const text = readFileSync(path.join(ARCHIVE_DIR, name), 'utf8')
            expect(createHash('sha256').update(text).digest('hex'), name).toBe(manifest[name])
            expect(text, name).not.toMatch(/\[PREENCHER|\{\{/)
        }
    })

    it('toda versão em vigor no backend tem a cópia arquivada', async () => {
        if (!existsSync(BACKEND_LEGAL)) return
        const { LEGAL_DOCUMENT_VERSIONS } = await import(/* @vite-ignore */ pathToFileURL(BACKEND_LEGAL).href)
        const pageIds = { terms: ['terms', 'data-processing'], privacy: ['privacy', 'booking-notice'] }
        for (const [document, version] of Object.entries(LEGAL_DOCUMENT_VERSIONS)) {
            if (!version) continue
            for (const pageId of pageIds[document]) {
                expect(files, `${document} ${version}: rode npm run legal:snapshot -- ${document} ${version}`).toContain(`${pageId}-${version}.md`)
            }
        }
    })
})

describe('npm run legal:snapshot', () => {
    let dir
    afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }) })

    function setup(texts) {
        dir = mkdtempSync(path.join(tmpdir(), 'naval-legal-'))
        mkdirSync(path.join(dir, 'versoes'))
        writeFileSync(path.join(dir, 'versoes', 'manifest.json'), '{}\n')
        for (const [file, text] of Object.entries(texts)) writeFileSync(path.join(dir, file), text)
    }

    function run(...args) {
        try {
            return { code: 0, output: execFileSync(process.execPath, [SCRIPT, ...args], { env: { ...process.env, NAVAL_LEGAL_DIR: dir }, encoding: 'utf8', stdio: 'pipe' }) }
        } catch (error) {
            return { code: error.status, output: `${error.stdout}${error.stderr}` }
        }
    }

    it('congela Termos e Anexo, registra o hash e nunca sobrescreve', () => {
        setup({ 'termos.md': '# Termos\n\nPlano {{plano.mensal}}.\n', 'tratamento-de-dados.md': '# Anexo\n' })

        const first = run('terms', '2026-12-15')
        expect(first.code).toBe(0)
        const archived = readFileSync(path.join(dir, 'versoes', 'terms-2026-12-15.md'), 'utf8')
        expect(archived).toBe('# Termos\n\nPlano R$ 35,00 por mês.\n')
        const manifest = JSON.parse(readFileSync(path.join(dir, 'versoes', 'manifest.json'), 'utf8'))
        expect(manifest['terms-2026-12-15.md']).toBe(createHash('sha256').update(archived).digest('hex'))
        expect(manifest['data-processing-2026-12-15.md']).toBeTruthy()

        const again = run('terms', '2026-12-15')
        expect(again.code).toBe(1)
        expect(again.output).toContain('já existe')
    })

    it('recusa texto com itens a preencher, documento ou data inválidos', () => {
        setup({ 'termos.md': '# Termos\n\nAviso com [PREENCHER: prazo] de antecedência.\n', 'tratamento-de-dados.md': '# Anexo\n' })
        expect(run('terms', '2026-12-15').output).toContain('para preencher')
        expect(run('cookies', '2026-12-15').output).toContain('terms ou privacy')
        expect(run('terms', '15/12/2026').output).toContain('AAAA-MM-DD')
        expect(readdirSync(path.join(dir, 'versoes'))).toEqual(['manifest.json'])
    })
})
