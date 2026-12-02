import { useEffect, useRef, useState } from 'react'
import SubscribeForm from '../../../components/billing/SubscribeForm.jsx'
import Dialog from '../../../components/ui/Dialog.jsx'
import Icon from '../../../components/ui/Icon.jsx'
import { useSetBilling } from '../../../hooks/useProfile.js'
import { cancelSubscription, getBilling } from '../../../services/billingApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { BILLING_POLL_INTERVAL_MS, BILLING_TYPE_LABELS, CANCEL_ERROR_MESSAGES, SUBSCRIPTION_PRICE_LABEL, billingSummary, canCancel, formatDateOnly, safePaymentUrl } from '../../../utils/billing.js'
import Feedback from './SettingsFeedback.jsx'

function CancelDialog({ details, canceling, onConfirm, onClose }) {
    const consequence = details.status === 'active'
        ? `O painel e sua página de agendamento continuam funcionando até ${formatDateOnly(details.currentPeriodEnd)}. Depois disso, ficam bloqueados.`
        : 'Como a mensalidade está em atraso, o painel e sua página de agendamento serão bloqueados agora.'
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

export default function BillingPanel({ activeTab }) {
    const setBilling = useSetBilling()
    const [details, setDetails] = useState(null)
    const [loadError, setLoadError] = useState('')
    const [reloadKey, setReloadKey] = useState(0)
    const [confirming, setConfirming] = useState(false)
    const [canceling, setCanceling] = useState(false)
    const [feedback, setFeedback] = useState(null)
    const [paymentUrl, setPaymentUrl] = useState(null)
    const [cardCheckout, setCardCheckout] = useState(null)
    // The submit button unmounts when the card step opens; move focus with it.
    const focusTarget = useRef(null)
    const cardTitleRef = useRef(null)
    const isActiveTab = activeTab === 'billing'
    // Canceled in the paid period or on a free trial: subscribing charges only when that period ends.
    const canSubscribeAhead = details?.status === 'canceled' || details?.status === 'trial'
    const onTrial = details?.status === 'trial'
    const waitingCard = Boolean(cardCheckout) || Boolean(canSubscribeAhead && details.cardPending)

    useEffect(() => {
        if (!isActiveTab) return undefined
        let active = true
        getBilling()
            .then((loaded) => { if (active) { setDetails(loaded); setLoadError('') } })
            .catch((error) => { if (active) setLoadError(getErrorMessage(error, 'Não foi possível carregar a assinatura.')) })
        return () => { active = false }
    }, [isActiveTab, reloadKey])

    useEffect(() => {
        const target = focusTarget.current
        focusTarget.current = null
        if (target === 'card') cardTitleRef.current?.focus()
        if (target === 'form') document.getElementById('subscribe-document')?.focus()
    }, [cardCheckout])

    function applyBilling(updated) {
        setDetails(updated)
        setBilling?.({ status: updated.status, hasAccess: updated.hasAccess, currentPeriodEnd: updated.currentPeriodEnd })
    }

    // Card reactivation: Asaas creates the subscription after the owner
    // registers the card in another tab; keep asking until it shows up.
    useEffect(() => {
        if (!isActiveTab || !waitingCard) return undefined
        let active = true
        const timer = setInterval(async () => {
            try {
                const latest = await getBilling()
                if (!active) return
                setDetails(latest)
                if (latest.status !== 'active') return
                setBilling?.({ status: latest.status, hasAccess: latest.hasAccess, currentPeriodEnd: latest.currentPeriodEnd })
                setCardCheckout(null)
                setFeedback({ type: 'success', text: `Assinatura reativada. A primeira cobrança no cartão será em ${formatDateOnly(latest.currentPeriodEnd)}.` })
            } catch {
                // Keep polling; a temporary failure must not stop the check.
            }
        }, BILLING_POLL_INTERVAL_MS)
        return () => {
            active = false
            clearInterval(timer)
        }
    }, [isActiveTab, waitingCard, setBilling])

    async function handleCancel() {
        setCanceling(true)
        try {
            applyBilling(await cancelSubscription())
            setFeedback({ type: 'success', text: 'Plano cancelado. Você não será mais cobrado.' })
            setConfirming(false)
        } catch (error) {
            setFeedback({ type: 'error', text: getErrorMessage(error, 'Não foi possível cancelar o plano.', CANCEL_ERROR_MESSAGES) })
            setConfirming(false)
        } finally {
            setCanceling(false)
        }
    }

    function handleResubscribe(result) {
        if (result.firstChargeOn) {
            focusTarget.current = 'card'
            setCardCheckout({ url: safePaymentUrl(result.checkoutUrl), firstChargeOn: result.firstChargeOn })
            return
        }
        const checkoutUrl = safePaymentUrl(result.checkoutUrl)
        setPaymentUrl(checkoutUrl)
        if (!checkoutUrl) {
            setFeedback({
                type: 'success',
                text: onTrial
                    ? `Assinatura confirmada. A primeira cobrança será em ${formatDateOnly(details.currentPeriodEnd)}, quando o teste acabar.`
                    : 'Assinatura reativada.'
            })
        }
        setReloadKey((key) => key + 1)
    }

    function handleChangeMethod() {
        focusTarget.current = 'form'
        setCardCheckout(null)
    }

    const summary = details ? billingSummary(details) : null
    const openInvoice = paymentUrl ?? safePaymentUrl(details?.invoiceUrl)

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
                            <strong>Plano NAVAL · {SUBSCRIPTION_PRICE_LABEL}</strong>
                            <span className={`ui-badge${summary.tone === 'neutral' ? '' : ` ui-badge--${summary.tone}`}`}>{summary.label}</span>
                        </div>
                        <p className="billing-summary__detail">{summary.detail}</p>
                        {details.billingType && (
                            <dl>
                                <div><dt>Forma de pagamento</dt><dd>{BILLING_TYPE_LABELS[details.billingType] ?? details.billingType}</dd></div>
                            </dl>
                        )}
                    </div>

                    {(openInvoice || canCancel(details)) && (
                        <div className="dashboard-management__actions billing-panel__actions">
                            {openInvoice && (
                                <a className="ui-button ui-button--primary" href={openInvoice} target="_blank" rel="noopener noreferrer">
                                    Pagar mensalidade em aberto<Icon name="external" />
                                </a>
                            )}
                            {canCancel(details) && (
                                <button className="dashboard-management__danger" type="button" onClick={() => setConfirming(true)}>Cancelar plano</button>
                            )}
                        </div>
                    )}

                    {cardCheckout && (
                        <div className="billing-waiting">
                            <h3 className="billing-waiting__title" ref={cardTitleRef} tabIndex={-1}>Último passo: cadastrar o cartão</h3>
                            <p>Cadastre o cartão na página do Asaas. Nada é cobrado agora: a primeira cobrança de R$ 35,00 será em {formatDateOnly(cardCheckout.firstChargeOn)}.</p>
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

                    {canSubscribeAhead && !paymentUrl && !cardCheckout && (
                        <div className="billing-panel__resubscribe">
                            <h3>{onTrial ? 'Assinar o NAVAL' : 'Reativar assinatura'}</h3>
                            {onTrial && details.hasAccess && (
                                <p>Assine agora e continue sem interrupção: nada é cobrado antes de {formatDateOnly(details.currentPeriodEnd)}, quando o teste acaba.</p>
                            )}
                            {details.cardPending && (
                                <p>Não concluiu o cadastro do cartão? Gere um novo link abaixo; o anterior deixa de valer.</p>
                            )}
                            <SubscribeForm
                                onCheckout={handleResubscribe}
                                submitLabel={`${onTrial ? 'Assinar' : 'Reativar'} por ${SUBSCRIPTION_PRICE_LABEL}`}
                            />
                        </div>
                    )}
                </div>
            )}

            {confirming && details && (
                <CancelDialog details={details} canceling={canceling} onConfirm={handleCancel} onClose={() => setConfirming(false)} />
            )}
        </section>
    )
}
