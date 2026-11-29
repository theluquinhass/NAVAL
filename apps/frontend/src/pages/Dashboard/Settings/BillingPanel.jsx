import { useEffect, useState } from 'react'
import SubscribeForm from '../../../components/billing/SubscribeForm.jsx'
import Dialog from '../../../components/ui/Dialog.jsx'
import { useSetBilling } from '../../../hooks/useProfile.js'
import { cancelSubscription, getBilling } from '../../../services/billingApi.js'
import { getErrorMessage } from '../../../utils/dashboard.js'
import { BILLING_TYPE_LABELS, CANCEL_ERROR_MESSAGES, SUBSCRIPTION_PRICE_LABEL, billingSummary, canCancel, formatDateOnly } from '../../../utils/billing.js'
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
    const isActiveTab = activeTab === 'billing'

    useEffect(() => {
        if (!isActiveTab) return undefined
        let active = true
        getBilling()
            .then((loaded) => { if (active) { setDetails(loaded); setLoadError('') } })
            .catch((error) => { if (active) setLoadError(getErrorMessage(error, 'Não foi possível carregar a assinatura.')) })
        return () => { active = false }
    }, [isActiveTab, reloadKey])

    function applyBilling(updated) {
        setDetails(updated)
        setBilling?.({ status: updated.status, hasAccess: updated.hasAccess })
    }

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
        setPaymentUrl(result.checkoutUrl)
        if (!result.checkoutUrl) setFeedback({ type: 'success', text: 'Assinatura reativada.' })
        setReloadKey((key) => key + 1)
    }

    const summary = details ? billingSummary(details) : null
    const openInvoice = paymentUrl ?? details?.invoiceUrl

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
                <>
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

                    {openInvoice && (
                        <a className="ui-button ui-button--primary" href={openInvoice} target="_blank" rel="noopener noreferrer">
                            Pagar mensalidade em aberto
                        </a>
                    )}

                    {canCancel(details) && (
                        <div className="dashboard-management__actions">
                            <button className="dashboard-management__danger" type="button" onClick={() => setConfirming(true)}>Cancelar plano</button>
                        </div>
                    )}

                    {details.status === 'canceled' && !paymentUrl && (
                        <div className="settings__resubscribe">
                            <h3>Reativar assinatura</h3>
                            <SubscribeForm onCheckout={handleResubscribe} submitLabel={`Reativar por ${SUBSCRIPTION_PRICE_LABEL}`} />
                        </div>
                    )}
                </>
            )}

            {confirming && details && (
                <CancelDialog details={details} canceling={canceling} onConfirm={handleCancel} onClose={() => setConfirming(false)} />
            )}
        </section>
    )
}
