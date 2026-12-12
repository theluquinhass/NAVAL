import app from './app.js'
import { missingBillingConfig } from './config/billing.js'
import { pruneAccessLogs } from './middlewares/accessLog.js'
import { getEmailConfig } from './config/email.js'
import { sendTrialEndingReminders } from './services/trialReminder.js'
import { getPushConfig } from './config/push.js'

const port = Number(process.env.PORT) || 3000
const SHUTDOWN_TIMEOUT_MS = 8_000

const missingBilling = missingBillingConfig()
if (missingBilling.length > 0) {
    console.warn(`[startup] cobrança incompleta: confira ${missingBilling.join(', ')} (sem isso barbearias novas não conseguem assinar)`)
}

if (process.env.NODE_ENV === 'production' && !getPushConfig()) {
    console.warn('[startup] VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY/VAPID_SUBJECT vazios: as notificações no celular ficam desligadas')
}

if (process.env.NODE_ENV === 'production' && !getEmailConfig()) {
    console.warn('[startup] RESEND_API_KEY vazio: a confirmação da assinatura e os avisos de agendamento por e-mail não serão enviados')
}

const accessLogDir = process.env.ACCESS_LOG_DIR
const DAY_MS = 24 * 60 * 60 * 1000
if (accessLogDir) {
    // Deletes access records past the 6-month retention, now and once a day.
    const prune = () => pruneAccessLogs({ dir: accessLogDir })
        .catch((error) => console.error(`[access-log] falha ao apagar registros vencidos: ${error.message}`))
    prune()
    setInterval(prune, DAY_MS).unref()
} else if (process.env.NODE_ENV === 'production') {
    console.warn('[startup] ACCESS_LOG_DIR vazio: registros de acesso (Marco Civil, art. 15) não estão sendo guardados')
}

// E-mails owners whose free trial ends in the next days (once per trial).
// Hourly, so a restart or a failed send is retried the same day.
const HOUR_MS = 60 * 60 * 1000
if (getEmailConfig()) {
    const remindTrials = () => sendTrialEndingReminders()
        .then(({ sent, failed }) => {
            if (sent || failed) console.log(`[trial-reminder] ${sent} enviado(s), ${failed} com falha`)
        })
    remindTrials()
    setInterval(remindTrials, HOUR_MS).unref()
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
