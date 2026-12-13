import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
    ACCESS_LOG_RETENTION_DAYS,
    accessLogFileName,
    clientPort,
    createAccessLog,
    pruneAccessLogs
} from '../src/middlewares/accessLog.js'

const dirs = []
async function tempDir() {
    const dir = await mkdtemp(path.join(tmpdir(), 'naval-access-'))
    dirs.push(dir)
    return dir
}
after(async () => Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true }))))

const trustLoopback = (address) => address === '127.0.0.1'

function fakeRequest({ peer = '203.0.113.9', peerPort = 40000, headers = {}, ...rest } = {}) {
    return {
        ip: '198.51.100.7',
        method: 'POST',
        originalUrl: '/booking/barbearia-demo/appointments?phone=84999991234',
        socket: { remoteAddress: peer, remotePort: peerPort },
        app: { get: (name) => (name === 'trust proxy fn' ? trustLoopback : undefined) },
        get: (name) => headers[name.toLowerCase()],
        ...rest
    }
}

function finish(middleware, req, statusCode = 201) {
    const res = Object.assign(new EventEmitter(), { statusCode })
    let passed = false
    middleware(req, res, () => { passed = true })
    res.emit('finish')
    return passed
}

async function waitForFile(file) {
    for (let i = 0; i < 50; i += 1) {
        try {
            return await readFile(file, 'utf8')
        } catch {
            await new Promise((resolve) => setTimeout(resolve, 10))
        }
    }
    throw new Error(`arquivo não criado: ${file}`)
}

test('grava um registro por requisição com data, IP, porta, rota sem query e usuário', async () => {
    const dir = await tempDir()
    const now = new Date('2026-12-03T15:00:00.000Z')
    const log = createAccessLog({ dir, now: () => now })

    const passed = finish(log, fakeRequest({ user: { id: 'user-1' } }))
    const content = await waitForFile(path.join(dir, 'access-2026-12-03.jsonl'))

    assert.equal(passed, true)
    assert.deepEqual(JSON.parse(content), {
        ts: '2026-12-03T15:00:00.000Z',
        ip: '198.51.100.7',
        port: 40000,
        method: 'POST',
        path: '/booking/barbearia-demo/appointments',
        status: 201,
        userId: 'user-1'
    })
    assert.equal((await stat(path.join(dir, 'access-2026-12-03.jsonl'))).mode & 0o777, 0o600)
})

test('falha ao gravar não derruba a requisição', async () => {
    const append = async () => { throw new Error('disco cheio') }
    const log = createAccessLog({ dir: await tempDir(), append })
    const originalError = console.error
    const errors = []
    console.error = (message) => errors.push(message)
    try {
        assert.equal(finish(log, fakeRequest()), true)
        await new Promise((resolve) => setTimeout(resolve, 20))
    } finally {
        console.error = originalError
    }
    assert.equal(errors.length, 1)
})

test('porta de origem vem do proxy confiável e é ignorada de qualquer outro', () => {
    const viaProxy = fakeRequest({ peer: '127.0.0.1', peerPort: 5555, headers: { 'x-client-port': '51234' } })
    assert.equal(clientPort(viaProxy, trustLoopback), 51234)

    const forged = fakeRequest({ peer: '203.0.113.9', peerPort: 40000, headers: { 'x-client-port': '1' } })
    assert.equal(clientPort(forged, trustLoopback), 40000)

    const invalid = fakeRequest({ peer: '127.0.0.1', peerPort: 5555, headers: { 'x-client-port': 'abc' } })
    assert.equal(clientPort(invalid, trustLoopback), 5555)
})

test('apaga só os arquivos diários além dos 6 meses de guarda', async () => {
    const dir = await tempDir()
    const now = new Date('2026-12-03T12:00:00.000Z')
    const day = 24 * 60 * 60 * 1000
    const keptEdge = accessLogFileName(new Date(now.getTime() - ACCESS_LOG_RETENTION_DAYS * day))
    const expired = accessLogFileName(new Date(now.getTime() - (ACCESS_LOG_RETENTION_DAYS + 1) * day))
    for (const name of [keptEdge, expired, 'access-2026-12-03.jsonl', 'outro-arquivo.txt']) {
        await writeFile(path.join(dir, name), '')
    }

    const deleted = await pruneAccessLogs({ dir, now })

    assert.deepEqual(deleted, [expired])
    assert.deepEqual((await readdir(dir)).sort(), [keptEdge, 'access-2026-12-03.jsonl', 'outro-arquivo.txt'].sort())
    assert.ok(ACCESS_LOG_RETENTION_DAYS >= 183, 'guarda mínima de 6 meses')
})

test('limpeza tolera diretório ainda inexistente', async () => {
    assert.deepEqual(await pruneAccessLogs({ dir: path.join(await tempDir(), 'nao-existe') }), [])
})

test('falha ao criar o diretório de registros é informada uma vez, com a causa', async () => {
    const parent = await tempDir()
    const blocker = path.join(parent, 'not-a-dir')
    await writeFile(blocker, '')
    const originalError = console.error
    const errors = []
    console.error = (message) => errors.push(message)
    try {
        const log = createAccessLog({ dir: path.join(blocker, 'logs') })
        assert.equal(finish(log, fakeRequest()), true)
        assert.equal(finish(log, fakeRequest()), true)
        await new Promise((resolve) => setTimeout(resolve, 20))
    } finally {
        console.error = originalError
    }
    assert.equal(errors.length, 1)
    assert.match(errors[0], /criar o diretório/)
    assert.match(errors[0], /ENOTDIR/)
})
