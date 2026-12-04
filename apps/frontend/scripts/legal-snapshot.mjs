#!/usr/bin/env node
// Freezes the current text of a legal document as a published version.
//   npm run legal:snapshot -- terms 2026-12-15
//   npm run legal:snapshot -- privacy 2026-12-15
// "terms" archives the Terms and the Data Processing Annex (part of the
// contract); "privacy" archives the Privacy Policy and the booking notice.
// The copy is filled with the supplier data of today and can never be
// overwritten. Then set the same version in apps/backend/src/config/legal.js.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { fillTokens } from '../src/legal/entity.js'

// NAVAL_LEGAL_DIR only for tests: points the script at a temporary copy.
const LEGAL_DIR = process.env.NAVAL_LEGAL_DIR || fileURLToPath(new URL('../src/legal/', import.meta.url))
const ARCHIVE_DIR = path.join(LEGAL_DIR, 'versoes')
const MANIFEST = path.join(ARCHIVE_DIR, 'manifest.json')
const DOCUMENTS = {
    terms: [['terms', 'termos.md'], ['data-processing', 'tratamento-de-dados.md']],
    privacy: [['privacy', 'privacidade.md'], ['booking-notice', 'aviso-agendamento.md']]
}

function fail(message) {
    console.error(`Erro: ${message}`)
    process.exit(1)
}

const [document, version] = process.argv.slice(2)
if (!DOCUMENTS[document]) fail('informe o documento: terms ou privacy.')
if (!/^\d{4}-\d{2}-\d{2}$/.test(version ?? '')) fail('informe a versão no formato AAAA-MM-DD (a data em que passa a valer).')

const snapshots = DOCUMENTS[document].map(([pageId, file]) => {
    const text = fillTokens(readFileSync(path.join(LEGAL_DIR, file), 'utf8'))
    const pending = text.match(/\[PREENCHER[^\]]*\]|\{\{[^}]+\}\}/g)
    if (pending) fail(`${file} ainda tem ${pending.length} item(ns) para preencher, por exemplo ${pending[0]}.`)
    const target = `${pageId}-${version}.md`
    if (existsSync(path.join(ARCHIVE_DIR, target))) fail(`${target} já existe. Versões publicadas não mudam: use outra data.`)
    return { target, text }
})

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
for (const { target, text } of snapshots) {
    writeFileSync(path.join(ARCHIVE_DIR, target), text, { flag: 'wx' })
    manifest[target] = createHash('sha256').update(text).digest('hex')
    console.log(`Arquivado: src/legal/versoes/${target}`)
}
writeFileSync(MANIFEST, `${JSON.stringify(Object.fromEntries(Object.entries(manifest).sort()), null, 2)}\n`)
console.log(`Agora defina ${document}: '${version}' em apps/backend/src/config/legal.js e faça o commit dos arquivos novos.`)
