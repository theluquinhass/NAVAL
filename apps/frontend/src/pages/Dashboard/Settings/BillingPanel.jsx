import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import SubscribeForm from '../../../components/billing/SubscribeForm.jsx'
import Dialog from '../../../components/ui/Dialog.jsx'
import Icon from '../../../components/ui/Icon.jsx'
import { useSetBilling } from '../../../hooks/useProfile.js'
import { useToast } from '../../../components/ui/feedbackContext.js'
import { cancelSubscription, getBilling, getRefundEligibility, requestRefund } from '../../../services/billingApi.js'
import { fortalezaToday, getErrorMessage } from '../../../utils/dashboard.js'
import { BILLING_POLL_INTERVAL_MS, BILLING_TYPE_LABELS, billingErrorMessage, billingSummary, canCancel, formatBrl, formatDateOnly, lastCanceledDay, planOf, planPriceLabel, safePaymentUrl } from '../../../utils/billing.js'
import Feedback from './SettingsFeedback.jsx'
import PlanChangeDialog from './PlanChangeDialog.jsx'

const PLAN_STATUSES = ['active', 'past_due', 'canceled']

function CancelDialog({ details, canceling, onConfirm, onClose }) {
    const consequence = details.status === 'active'
        ? `O painel e sua página de agendamento continuam funcionando até ${formatDateOnly(lastCanceledDay(details.currentPeriodEnd))}. Depois disso, ficam bloqueados.`
        : 'Como o pagamento está em atraso, o painel e sua página de agendamento serão bloqueados agora.'
    return (
        <Dialog title="Cancelar plano?" titleId="billing-cancel-title" onClose={onClose}>
            <p>Você não será mais cobrado. {consequence}</p>
            <p>Seus dados ficam guardados e você pode assinar de novo quando quiser.</p>
            <div className="ui-dialog__actions">
                <button className="ui-button ui-button--secondary" type="button" onClick={onClose}>Manter plano</button>
                <button className="ui-button ui-button--danger" type="button" disabled={canceling} onClick={onConfirm}>
                    {canceling ? 'Cancelando...' : 'Cancelar plano'}
                </button>
            </div>
        </Dialog>
    )
}

function formatRefundValue(value) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value))
}

// Withdrawal within 7 days (CDC, art. 49; Terms, item 7).
function RefundDialog({ refund, refunding, onConfirm, onClose }) {
    return (
        <Dialog title="Desistir e receber o reembolso?" titleId="billing-refund-title" onClose={onClose}>
            <p>O plano é cancelado agora, sem novas cobranças, e devolvemos <strong>{formatRefundValue(refund.value)}</strong> pelo mesmo meio de pagamento.</p>
            <p>O acesso ao painel e à sua página de agendamento termina hoje. Seus dados ficam guardados, e você pode baixá-los ou assinar de novo quando quiser.</p>
            <p>No cartão, o estorno aparece na fatura conforme o prazo do banco. No Pix, o valor volta para a conta que pagou.</p>
            <div className="ui-dialog__actions">
                <button className="ui-button ui-button--secondary" type="button" onClick={onClose}>Continuar com o plano</button>
                <button className="ui-button ui-button--danger" type="button" disabled={refunding} onClick={onConfirm}>
                    {refunding ? 'Devolvendo...' : 'Desistir e receber o reembolso'}
                </button>
            </div>
        </Dialog>
    )
}

export default function BillingPanel({ activeTab }) {
    const setBilling = useSetBilling()
    const [details, setDetails] = useState(null)
    const [loadError, setLoadError] = useState('')
    const [reloadKey, setReloadKey] = useState(0)
    const [confirming, setConfirming] = useState(false)
    const [changingPlan, setChangingPlan] = useState(false)
    const [canceling, setCanceling] = useState(false)
    const [feedback, setFeedback] = useState(null)
    const [refund, setRefund] = useState(null)
    const [confirmingRefund, setConfirmingRefund] = useState(false)
    const [refunding, setRefunding] = useState(false)
    const [pendingRefund, setPendingRefund] = useState(null)
    const notify = useToast()
    const [paymentUrl, setPaymentUrl] = useState(null)
    const [cardCheckout, setCardCheckout] = useState(null)
    // The submit button unmounts when the card step opens; move focus with it.
    const focusTarget = useRef(null)
    const cardTitleRef = useRef(null)
    const isActiveTab = activeTab === 'billing'
    // Canceled in the paid period, on a free trial or active with nothing
    // renewing it: subscribing charges only when that period ends.
    const needsSubscription = details?.status === 'active' && details.needsSubscription === true
    const canSubscribeAhead = details?.status === 'canceled' || details?.status === 'trial' || needsSubscription
    const onTrial = details?.status === 'trial'
    // Late but still inside the tolerance: a new charge in another method.
    const [switchingMethod, setSwitchingMethod] = useState(false)
    const canSwitchMethod = details?.status === 'past_due' && details.hasAccess
    const waitingCard = Boolean(cardCheckout) || Boolean(canSubscribeAhead && details.cardPending)

    useEffect(() => {
        if (!isActiveTab) return undefined
        let active = true
        getBilling()
            .then((loaded) => {
                if (!active) return
                setDetails(loaded)
                setLoadError('')
                // A charge generated here and already paid: no stale "Pagar" link
                // (a still-open charge comes back in loaded.invoiceUrl).
                const stillOwing = ['pending', 'past_due'].includes(loaded.status)
                    || (loaded.status === 'active' && !(loaded.currentPeriodEnd >= fortalezaToday()))
                if (!stillOwing) setPaymentUrl(null)
            })
            .catch((error) => { if (active) setLoadError(getErrorMessage(error, 'Não foi possível carregar a assinatura.')) })
        return () => { active = false }
    }, [isActiveTab, reloadKey])

    // Only an owner who paid can be refunded; the API checks the 7 days.
    const hasPaid = ['active', 'past_due', 'canceled'].includes(details?.status)
    useEffect(() => {
        if (!isActiveTab || !hasPaid) return undefined
        let active = true
        getRefundEligibility()
            .then((result) => {
                if (!active) return
                setRefund(result?.eligible ? result : null)
                setPendingRefund(result?.pending ? result : null)
            })
            .catch(() => {
                if (!active) return
                setRefund(null)
                setPendingRefund(null)
            })
        return () => { active = false }
    }, [isActiveTab, hasPaid, reloadKey])

    // Layout effect: it runs with the render that asked for the focus. A passive
    // effect could run after the next click and discard that click's target.
    useLayoutEffect(() => {
        const target = focusTarget.current
        focusTarget.current = null
        if (target === 'card') cardTitleRef.current?.focus()
        if (target === 'form') document.getElementById('subscribe-document')?.focus()
    }, [cardCheckout])

    function applyBilling(updated) {
        setDetails(updated)
        setBilling?.({ status: updated.status, hasAccess: updated.hasAccess, currentPeriodEnd: updated.currentPeriodEnd })
    }
    // Read by the payment polling without restarting it on every render.
    const applyBillingRef = useRef(applyBilling)
    useEffect(() => { applyBillingRef.current = applyBilling })

    // Card reactivation: Asaas creates the subscription after the owner
    // registers the card in another tab; keep asking until it shows up.
    useEffect(() => {
        if (!isActiveTab || !waitingCard) return undefined
        let active = true
        let timer = null
        // Chained timeouts: the next check only after the previous answer, so a
        // slow API never has overlapping requests (an older answer arriving last
        // would show the old status again).
        async function check() {
            try {
                const latest = await getBilling()
                if (!active) return
                setDetails(latest)
                if (latest.status === 'active' && latest.hasAsaasSubscription) {
                    setBilling?.({ status: latest.status, hasAccess: latest.hasAccess, currentPeriodEnd: latest.currentPeriodEnd })
                    setCardCheckout(null)
                    setFeedback({ type: 'success', text: `Assinatura reativada. A primeira cobrança no cartão será em ${formatDateOnly(latest.currentPeriodEnd)}.` })
                    return
                }
            } catch {
                // Keep polling; a temporary failure must not stop the check.
            }
            if (active) timer = setTimeout(check, BILLING_POLL_INTERVAL_MS)
        }
        timer = setTimeout(check, BILLING_POLL_INTERVAL_MS)
        return () => {
            active = false
            clearTimeout(timer)
        }
    }, [isActiveTab, waitingCard, setBilling])

    // A charge generated here (other payment method): once Asaas confirms it,
    // the panel shows the new status and drops the payment link.
    useEffect(() => {
        if (!isActiveTab || !paymentUrl) return undefined
        let active = true
        let timer = null
        async function check() {
            try {
                const latest = await getBilling()
                if (!active) return
                // Paid: active with the period moved ahead (an active plan in its
                // tolerance is already 'active' before paying).
                if (latest.status === 'active' && latest.currentPeriodEnd >= fortalezaToday()) {
                    setPaymentUrl(null)
                    applyBillingRef.current(latest)
                    setFeedback({ type: 'success', text: 'Pagamento confirmado. Obrigado!' })
                    return
                }
            } catch {
                // Keep polling; a temporary failure must not stop the check.
            }
            if (active) timer = setTimeout(check, BILLING_POLL_INTERVAL_MS)
        }
        timer = setTimeout(check, BILLING_POLL_INTERVAL_MS)
        return () => {
            active = false
            clearTimeout(timer)
        }
    }, [isActiveTab, paymentUrl])

    async function handleCancel() {
        setCanceling(true)
        try {
            applyBilling(await cancelSubscription())
            setFeedback({ type: 'success', text: 'Plano cancelado. Você não será mais cobrado.' })
            setConfirming(false)
        } catch (error) {
            setFeedback({ type: 'error', text: billingErrorMessage(error, 'Não foi possível cancelar o plano.') })
            setConfirming(false)
        } finally {
            setCanceling(false)
        }
    }

    async function handleRefund() {
        setRefunding(true)
        try {
            const { billing: updated, refundStatus } = await requestRefund()
            setRefund(null)
            setConfirmingRefund(false)
            if (refundStatus === 'pending') {
                // Money not returned yet: access stays until the refund is done.
                setFeedback({ type: 'success', text: `Plano cancelado. A devolução de ${formatRefundValue(refund.value)} foi pedida e está em análise no serviço de pagamento. O acesso continua até ela ser concluída.` })
            } else {
                notify(`Pronto: o plano foi cancelado e devolvemos ${formatRefundValue(refund.value)}.`)
            }
            // When done, access ends today and the panel moves to the subscription screen.
            applyBilling(updated)
        } catch (error) {
            setConfirmingRefund(false)
            setFeedback({ type: 'error', text: billingErrorMessage(error, 'Não foi possível concluir o reembolso.') })
            setReloadKey((key) => key + 1)
        } finally {
            setRefunding(false)
        }
    }

    function handlePlanChanged(updated, plan) {
        applyBilling(updated)
        setChangingPlan(false)
        setFeedback({
            type: 'success',
            text: `Plano trocado para o ${plan.label.toLowerCase()}. A próxima cobrança${updated.currentPeriodEnd ? `, em ${formatDateOnly(updated.currentPeriodEnd)},` : ''} será de ${formatBrl(plan.price)}.`
        })
    }

    function handleResubscribe(result) {
        setSwitchingMethod(false)
        if (result.firstChargeOn) {
            focusTarget.current = 'card'
            setCardCheckout({ url: safePaymentUrl(result.checkoutUrl), firstChargeOn: result.firstChargeOn, plan: result.plan })
            return
        }
        const checkoutUrl = safePaymentUrl(result.checkoutUrl)
        setPaymentUrl(checkoutUrl)
        if (!checkoutUrl) {
            // Nothing is charged now in these cases: the period that is still
            // running (free trial, admin release or a period already paid)
            // goes on and the first charge waits for its end. Say exactly
            // that, never "reativada" alone (it reads as if it had been paid).
            const firstCharge = `${formatBrl(planOf(result.plan ?? details.plan).price)}${result.billingType === 'PIX' ? ' no Pix' : ''}`
            const chargeOn = formatDateOnly(details.currentPeriodEnd)
            setFeedback({
                type: 'success',
                text: onTrial
                    ? `Assinatura confirmada. Nada é cobrado agora: a primeira cobrança, de ${firstCharge}, será em ${chargeOn}, o último dia do teste.`
                    : `Assinatura confirmada. Nada é cobrado agora: seu acesso continua e a primeira cobrança, de ${firstCharge}, será em ${chargeOn}.`
            })
        }
        setReloadKey((key) => key + 1)
    }

    function handleChangeMethod() {
        focusTarget.current = 'form'
        setCardCheckout(null)
    }

    const summary = details ? billingSummary(details) : null
    // Only a paying subscription that Asaas charges can switch (the API checks too).
    const canChangePlan = details?.status === 'active' && details.hasAsaasSubscription === true
    // Trial, pending and exempt owners never chose a plan: the column default is not theirs.
    const planTitle = details && PLAN_STATUSES.includes(details.status)
        ? `Plano ${planOf(details.plan).label} · ${planPriceLabel(details.plan)}`
        : 'Plano NAVAL'
    const openInvoice = paymentUrl ?? safePaymentUrl(details?.invoiceUrl)
    // Active Pix: the renewal is paid on the Asaas invoice, before it is due.
    const upcomingPix = details?.status === 'active' && !paymentUrl && details.invoiceDueDate
    const invoiceLabel = upcomingPix
        ? `Pagar com Pix (vence em ${formatDateOnly(details.invoiceDueDate)})`
        : 'Pagar cobrança em aberto'

    return (
        <section className="dashboard-management__panel settings__panel" role="tabpanel" id="settings-panel-billing" aria-labelledby="settings-tab-billing" hidden={!isActiveTab}>
            <div className="dashboard-management__panel-heading">
                <h2>Assinatura</h2>
                <p>Seu plano do NAVAL, a forma de pagamento e o cancelamento.</p>
            </div>

            <Feedback value={feedback} />

            {loadError && (
                <div className="settings__feedback settings__feedback--error" role="alert">
                    {loadError}{' '}
                    <button className="ui-button ui-button--ghost" type="button" onClick={() => setReloadKey((key) => key + 1)}>Tentar novamente</button>
                </div>
            )}
            {!details && !loadError && <p role="status">Carregando assinatura...</p>}

            {details && (
                <div className="billing-panel">
                    <div className="billing-summary">
                        <div className="billing-summary__plan">
                            <strong>{planTitle}</strong>
                            <span className={`ui-badge${summary.tone === 'neutral' ? '' : ` ui-badge--${summary.tone}`}`}>{summary.label}</span>
                        </div>
                        <p className="billing-summary__detail">{summary.detail}</p>
                        {details.billingType && (
                            <dl>
                                <div><dt>Forma de pagamento</dt><dd>{BILLING_TYPE_LABELS[details.billingType] ?? details.billingType}</dd></div>
                            </dl>
                        )}
                    </div>

                    {(openInvoice || canCancel(details) || canChangePlan) && (
                        <div className="dashboard-management__actions billing-panel__actions">
                            {openInvoice && (
                                <a className="ui-button ui-button--primary" href={openInvoice} target="_blank" rel="noopener noreferrer">
                                    {invoiceLabel}<Icon name="external" />
                                </a>
                            )}
                            {canChangePlan && (
                                <button className="ui-button ui-button--secondary" type="button" onClick={() => setChangingPlan(true)}>Trocar plano</button>
                            )}
                            {canCancel(details) && (
                                <button className="dashboard-management__danger" type="button" onClick={() => setConfirming(true)}>Cancelar plano</button>
                            )}
                        </div>
                    )}

                    {refund && (
                        <div className="billing-refund">
                            <h3>Mudou de ideia?</h3>
                            <p>
                                Até <strong>{formatDateOnly(refund.until)}</strong> você pode desistir do NAVAL e receber de volta os {formatRefundValue(refund.value)} do primeiro pagamento.
                            </p>
                            <button className="ui-button ui-button--secondary" type="button" onClick={() => setConfirmingRefund(true)}>
                                Desistir e receber o reembolso
                            </button>
                        </div>
                    )}

                    {pendingRefund && !refund && (
                        <div className="billing-refund">
                            <h3>Reembolso pedido</h3>
                            <p>
                                A devolução de {formatRefundValue(pendingRefund.value)} está em análise no serviço de pagamento. O acesso continua até ela ser concluída.
                            </p>
                        </div>
                    )}

                    {cardCheckout && (
                        <div className="billing-waiting">
                            <h3 className="billing-waiting__title" ref={cardTitleRef} tabIndex={-1}>Último passo: cadastrar o cartão</h3>
                            <p>Cadastre o cartão na página do Asaas. Nada é cobrado agora: a primeira cobrança de {formatBrl(planOf(cardCheckout.plan).price)} será em {formatDateOnly(cardCheckout.firstChargeOn)}.</p>
                            <div className="billing-waiting__actions">
                                {cardCheckout.url && (
                                    <a className="ui-button ui-button--primary" href={cardCheckout.url} target="_blank" rel="noopener noreferrer">
                                        Cadastrar cartão<Icon name="external" />
                                    </a>
                                )}
                                <button className="ui-button ui-button--secondary" type="button" onClick={handleChangeMethod}>Trocar forma de pagamento</button>
                            </div>
                            <p className="billing-waiting__status" role="status">Esperando a confirmação do cartão...</p>
                        </div>
                    )}

                    {canSwitchMethod && !paymentUrl && !switchingMethod && (
                        <button className="ui-button ui-button--secondary billing-panel__switch" type="button" onClick={() => setSwitchingMethod(true)}>
                            Pagar de outra forma (Pix ou outro cartão)
                        </button>
                    )}

                    {canSwitchMethod && switchingMethod && !paymentUrl && (
                        <div className="billing-panel__resubscribe">
                            <h3>Pagar de outra forma</h3>
                            <p>A cobrança em atraso é trocada por uma nova, com vencimento hoje, na forma que você escolher. Você continua com acesso até {formatDateOnly(details.graceEndsOn)} para pagar.</p>
                            <SubscribeForm onCheckout={handleResubscribe} submitVerb="Gerar cobrança" initialPlan={details.plan} />
                            <button className="ui-button ui-button--ghost" type="button" onClick={() => setSwitchingMethod(false)}>Voltar</button>
                        </div>
                    )}

                    {canSubscribeAhead && !paymentUrl && !cardCheckout && (
                        <div className="billing-panel__resubscribe">
                            <h3>{onTrial ? 'Assinar o NAVAL' : needsSubscription ? 'Assinar para continuar' : 'Reativar assinatura'}</h3>
                            {onTrial && details.hasAccess && (
                                <p>Assine agora e continue sem interrupção: nada é cobrado antes de {formatDateOnly(details.currentPeriodEnd)}, quando o teste acaba.</p>
                            )}
                            {needsSubscription && (
                                <p>Seu acesso está liberado até {formatDateOnly(details.graceEndsOn ?? details.currentPeriodEnd)}. Assine agora para continuar depois{details.currentPeriodEnd >= fortalezaToday() ? `: nada é cobrado antes de ${formatDateOnly(details.currentPeriodEnd)}` : ''}.</p>
                            )}
                            {details.cardPending && (
                                <p>Não concluiu o cadastro do cartão? Gere um novo link abaixo; o anterior deixa de valer.</p>
                            )}
                            <SubscribeForm
                                onCheckout={handleResubscribe}
                                submitVerb={onTrial || needsSubscription ? 'Assinar' : 'Reativar'}
                            />
                        </div>
                    )}
                </div>
            )}

            {confirming && details && (
                <CancelDialog details={details} canceling={canceling} onConfirm={handleCancel} onClose={() => setConfirming(false)} />
            )}

            {changingPlan && details && (
                <PlanChangeDialog details={details} onChanged={handlePlanChanged} onClose={() => setChangingPlan(false)} />
            )}

            {confirmingRefund && refund && (
                <RefundDialog refund={refund} refunding={refunding} onConfirm={handleRefund} onClose={() => setConfirmingRefund(false)} />
            )}
        </section>
    )
}
