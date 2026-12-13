import { appendFile, mkdir, readdir, unlink } from 'node:fs/promises'
import path from 'node:path'

// Access records ("registros de acesso a aplicações", Marco Civil da Internet,
// art. 15; Decreto 8.771/2016 as amended by Decreto 12.975/2026, which adds the
// source port). Kept for at least 6 months, under restricted access, then
// deleted. One JSON line per request, one file per UTC day. No bodies, no
// query strings: only what identifies the access (when, from where, by whom).

export const ACCESS_LOG_RETENTION_DAYS = 186 // 6 months plus a few days of margin
const DAY_MS = 24 * 60 * 60 * 1000
const FILE_PATTERN = /^access-(\d{4}-\d{2}-\d{2})\.jsonl$/
const CLIENT_PORT_HEADER = 'x-client-port'

/** 'access-YYYY-MM-DD.jsonl' for the UTC day of `date`. */
export function accessLogFileName(date) {
    return `access-${date.toISOString().slice(0, 10)}.jsonl`
}

function parsePort(value) {
    const port = Number(value)
    return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null
}

/**
 * Source port of the client. Behind a trusted proxy (Caddy → nginx) the real
 * port arrives in X-Client-Port; from anyone else the header is ignored.
 * @param {import('express').Request} req
 * @param {(address: string, hop: number) => boolean} isTrustedProxy
 */
export function clientPort(req, isTrustedProxy) {
    const peer = req.socket?.remoteAddress ?? ''
    if (peer && isTrustedProxy(peer, 0)) {
        const forwarded = parsePort(req.get(CLIENT_PORT_HEADER))
        if (forwarded) return forwarded
    }
    return parsePort(req.socket?.remotePort)
}

/** One access record. Path only (no query string: it may carry personal data). */
export function accessRecord(req, res, now, isTrustedProxy) {
    return {
        ts: now.toISOString(),
        ip: req.ip ?? null,
        port: clientPort(req, isTrustedProxy),
        method: req.method,
        path: (req.originalUrl ?? req.url ?? '').split('?')[0],
        status: res.statusCode,
        userId: req.user?.id ?? null
    }
}

/**
 * Express middleware that appends one record per finished request. Writing is
 * asynchronous and never fails the request; a directory or write error is
 * logged once.
 * @param {{ dir: string, now?: () => Date, append?: typeof appendFile }} options
 */
export function createAccessLog({ dir, now = () => new Date(), append = appendFile }) {
    let reportedError = false
    let ready = mkdir(dir, { recursive: true, mode: 0o700 }).catch((error) => {
        reportedError = true
        console.error(`[access-log] falha ao criar o diretório de registros de acesso: ${error.message}`)
    })

    return function accessLog(req, res, next) {
        res.on('finish', () => {
            const at = now()
            const isTrustedProxy = req.app?.get('trust proxy fn') ?? (() => false)
            const line = `${JSON.stringify(accessRecord(req, res, at, isTrustedProxy))}\n`
            ready = ready
                .then(() => append(path.join(dir, accessLogFileName(at)), line, { mode: 0o600 }))
                .catch((error) => {
                    if (reportedError) return
                    reportedError = true
                    console.error(`[access-log] falha ao gravar registro de acesso: ${error.message}`)
                })
        })
        next()
    }
}

/**
 * Deletes daily files older than the retention period.
 * @returns {Promise<string[]>} names of the deleted files
 */
export async function pruneAccessLogs({ dir, now = new Date(), retentionDays = ACCESS_LOG_RETENTION_DAYS, fs = { readdir, unlink } }) {
    let names
    try {
        names = await fs.readdir(dir)
    } catch (error) {
        if (error.code === 'ENOENT') return []
        throw error
    }
    const oldestKept = new Date(now.getTime() - retentionDays * DAY_MS).toISOString().slice(0, 10)
    const expired = names.filter((name) => {
        const match = FILE_PATTERN.exec(name)
        return match && match[1] < oldestKept
    })
    await Promise.all(expired.map((name) => fs.unlink(path.join(dir, name))))
    return expired
}
