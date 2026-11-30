import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const appUrl = new URL('../src/app.js', import.meta.url).href
const testDir = fileURLToPath(new URL('.', import.meta.url))

// Fresh process so the module-level startup checks run with this env.
// cwd is test/ so dotenv never loads a real .env file.
function startApp(env) {
    return spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(appUrl)})`], {
        cwd: testDir,
        env: { PATH: process.env.PATH, SUPABASE_URL: 'http://supabase.test', SUPABASE_PUBLISHABLE_KEY: 'test-key', ...env },
        encoding: 'utf8'
    })
}

test('production refuses CORS_ORIGIN=* (it would also send owners back to localhost after checkout)', () => {
    const result = startApp({ NODE_ENV: 'production', CORS_ORIGIN: '*' })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /CORS_ORIGIN/)
})

test('production starts with an explicit https origin', () => {
    const result = startApp({ NODE_ENV: 'production', CORS_ORIGIN: 'https://app.naval.test' })
    assert.equal(result.status, 0, result.stderr)
})
