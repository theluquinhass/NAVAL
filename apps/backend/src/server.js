import app from './app.js'
import { missingBillingConfig } from './config/billing.js'

const port = Number(process.env.PORT) || 3000
const SHUTDOWN_TIMEOUT_MS = 8_000

const missingBilling = missingBillingConfig()
if (missingBilling.length > 0) {
    console.warn(`[startup] cobrança incompleta: confira ${missingBilling.join(', ')} (sem isso barbearias novas não conseguem assinar)`)
}

const server = app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`)
})

// Docker sends SIGTERM on stop/redeploy: finish in-flight requests (payments,
// webhooks) instead of being killed mid-request, then exit.
function shutdown(signal) {
    console.log(`[server] ${signal} recebido, encerrando`)
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
