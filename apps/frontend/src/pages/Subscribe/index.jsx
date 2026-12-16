import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import SubscribeForm from '../../components/billing/SubscribeForm.jsx'
import Icon from '../../components/ui/Icon.jsx'
import { useAuth } from '../../hooks/useAuth.js'
import { useBilling, useRefreshProfile } from '../../hooks/useProfile.js'
import { getBilling } from '../../services/billingApi.js'
import { LOWEST_MONTHLY_LABEL, billingSummary, safePaymentUrl } from '../../utils/billing.js'
import './subscribe.css'
import DataRights from '../../components/account/DataRights.jsx'
import { usePageTitle } from '../../hooks/usePageTitle.js'

export const POLL_INTERVAL_MS = 5_000

// Where owners without access land: first payment, late payment past the
// grace period or a finished cancellation. Polls until the payment confirms.
export default function Subscribe() {
    usePageTitle('Assinatura')
    const billing = useBilling()
    const refreshProfile = useRefreshProfile()
    const { signOut } = useAuth()
    const [details, setDetails] = useState(null)
    const [paymentUrl, setPaymentUrl] = useState(null)
    const [changingMethod, setChangingMethod] = useState(false)
    // Subscription created but Asaas has not listed its invoice yet.
    const [awaitingInvoice, setAwaitingInvoice] = useState(false)
    // Focus follows the owner's action: the button they pressed unmounts.
    const focusTarget = useRef(null)
    const waitingTitleRef = useRef(null)

    useEffect(() => {
        let active = true
        getBilling()
            .then((loaded) => {
                if (!active) return
                setDetails(loaded)
                setPaymentUrl(safePaymentUrl(loaded.invoiceUrl))
            })
            .catch(() => { /* The form still works without the details. */ })
        return () => { active = false }
    }, [])

    const waiting = Boolean(paymentUrl) && !changingMethod

    // Layout effect: it runs with the render that asked for the focus. A passive
    // effect could run after the next click and discard that click's target.
    useLayoutEffect(() => {
        const target = focusTarget.current
        focusTarget.current = null
        if (target === 'waiting') waitingTitleRef.current?.focus()
        if (target === 'form') document.getElementById('subscribe-document')?.focus()
    }, [waiting])

    // The invoice link shows up a few seconds after the subscription: keep
    // asking for it (the form stays hidden, so a second click cannot create
    // another subscription).
    useEffect(() => {
        if (!awaitingInvoice) return undefined
        let active = true
        let timer = null
        async function check() {
            try {
                const latest = await getBilling()
                if (!active) return
                if (latest.hasAccess) {
                    await refreshProfile()
                    return
                }
                const url = safePaymentUrl(latest.invoiceUrl)
                if (url) {
                    focusTarget.current = 'waiting'
                    setAwaitingInvoice(false)
                    setPaymentUrl(url)
                    return
                }
            } catch {
                // Keep polling; a temporary failure must not stop the check.
            }
            if (active) timer = setTimeout(check, POLL_INTERVAL_MS)
        }
        timer = setTimeout(check, POLL_INTERVAL_MS)
        return () => {
            active = false
            clearTimeout(timer)
        }
    }, [awaitingInvoice, refreshProfile])

    // Chained timeouts: the next check is only scheduled after the previous one
    // finishes, so a slow API never gets overlapping requests.
    useEffect(() => {
        if (!waiting) return undefined
        let active = true
        let timer = null
        async function check() {
            try {
                const latest = await getBilling()
                if (active && latest.hasAccess) await refreshProfile()
            } catch {
                // Keep polling; a temporary failure must not stop the check.
            }
            if (active) timer = setTimeout(check, POLL_INTERVAL_MS)
        }
        timer = setTimeout(check, POLL_INTERVAL_MS)
        return () => {
            active = false
            clearTimeout(timer)
        }
    }, [waiting, refreshProfile])

    if (billing?.hasAccess) return <Navigate to="/dashboard" replace />

    function handleCheckout(result) {
        const checkoutUrl = safePaymentUrl(result.checkoutUrl)
        if (!checkoutUrl) {
            // The subscription exists but its invoice is not listed yet (or
            // access was already released): wait for one or the other.
            setChangingMethod(false)
            // The previous invoice was deleted with its subscription.
            setPaymentUrl(null)
            setAwaitingInvoice(true)
            Promise.resolve()
                .then(() => refreshProfile())
                .catch(() => { /* The polling below keeps trying. */ })
            return
        }
        focusTarget.current = 'waiting'
        setPaymentUrl(checkoutUrl)
        setChangingMethod(false)
    }

    function handleChangeMethod() {
        focusTarget.current = 'form'
        setChangingMethod(true)
    }

    const status = (details ?? billing)?.status
    const isFirstPayment = status === 'pending'
    const trialEnded = status === 'trial'
    const summary = billingSummary(details ?? billing)
    const heading = isFirstPayment ? 'Assine o NAVAL para começar'
        : trialEnded ? 'Seu teste grátis terminou'
            : 'Seu painel está bloqueado'
    const intro = isFirstPayment
        ? `Agenda online, clientes, aviso de retorno e financeiro a partir de ${LOWEST_MONTHLY_LABEL}. Sem fidelidade: cancele quando quiser.`
        : trialEnded
            ? `Assine para continuar usando a agenda online, os clientes e o financeiro a partir de ${LOWEST_MONTHLY_LABEL}. Enquanto isso, sua página de agendamento não recebe horários.`
            : `${summary.detail} Enquanto isso, sua página de agendamento também não recebe horários. ${waiting ? 'Pague a cobrança em aberto' : 'Assine de novo'} para liberar tudo.`

    return (
        <main className="subscribe-page">
            <section className="subscribe-card" aria-labelledby="subscribe-title">
                <span className="subscribe-card__brand"><span aria-hidden="true">N</span>NAVAL</span>
                <div className="subscribe-card__heading">
                    <h1 id="subscribe-title">{heading}</h1>
                    <p className="subscribe-card__intro">{intro}</p>
                </div>

                {awaitingInvoice && !waiting ? (
                    <div className="billing-waiting">
                        <h2 className="billing-waiting__title">Gerando sua cobrança</h2>
                        <p>Sua assinatura foi criada. O link de pagamento aparece aqui em alguns segundos: não precisa clicar de novo.</p>
                        <p className="billing-waiting__status" role="status">Esperando a cobrança do Asaas...</p>
                    </div>
                ) : waiting ? (
                    <div className="billing-waiting">
                        <h2 className="billing-waiting__title" ref={waitingTitleRef} tabIndex={-1}>Falta só pagar</h2>
                        <p>Abra a cobrança, conclua o pagamento e volte para esta tela: o painel é liberado assim que o pagamento for confirmado.</p>
                        <div className="billing-waiting__actions">
                            <a className="ui-button ui-button--primary" href={paymentUrl} target="_blank" rel="noopener noreferrer">
                                Abrir pagamento<Icon name="external" />
                            </a>
                            <button className="ui-button ui-button--secondary" type="button" onClick={handleChangeMethod}>Trocar forma de pagamento</button>
                        </div>
                        <p className="billing-waiting__status" role="status">Esperando a confirmação do pagamento...</p>
                    </div>
                ) : (
                    <SubscribeForm onCheckout={handleCheckout} />
                )}

                <details className="subscribe-card__data">
                    <summary>Baixar seus dados ou excluir a conta</summary>
                    <DataRights />
                </details>

                <button className="ui-button ui-button--ghost subscribe-card__signout" type="button" onClick={() => signOut()}>
                    Sair da conta
                </button>
            </section>
        </main>
    )
}
