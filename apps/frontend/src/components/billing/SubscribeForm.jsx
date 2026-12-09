import { useState } from 'react'
import Icon from '../ui/Icon.jsx'
import { startCheckout } from '../../services/billingApi.js'
import { getErrorMessage } from '../../utils/dashboard.js'
import { CHECKOUT_ERROR_MESSAGES, PLANS, SUGGESTED_PLAN, documentDigits, formatBrl, formatCpfCnpj, isPlausibleDocument, planMonthlyLabel, planOf, planPriceLabel, planSavings } from '../../utils/billing.js'
import './billing.css'

const METHODS = [
    { value: 'CREDIT_CARD', label: 'Cartão de crédito', hint: 'Cobrado sozinho a cada renovação. Recomendado.' },
    { value: 'PIX', label: 'Pix', hint: 'A cada renovação chega uma cobrança com QR Code para você pagar.' }
]

function PlanOption({ plan, checked, onSelect }) {
    const savings = planSavings(plan.id)
    return (
        <label className="subscribe-plan">
            <input type="radio" name="billing-plan" value={plan.id} checked={checked} onChange={() => onSelect(plan.id)} />
            <span className="subscribe-plan__body">
                <span className="subscribe-plan__name">
                    <strong>{plan.label}</strong>
                    {plan.highlight && <span className="ui-badge ui-badge--brand">{plan.highlight}</span>}
                </span>
                <span className="subscribe-plan__price">{planPriceLabel(plan.id)}</span>
                <small>
                    {plan.months === 1
                        ? 'Renova todo mês.'
                        : `${planMonthlyLabel(plan.id)} · ${plan.deal}: economize ${formatBrl(savings)}.`}
                </small>
            </span>
        </label>
    )
}

// Starts (or restarts) the subscription checkout. Card data is typed on the
// Asaas page; NAVAL only sends the CPF/CNPJ, the plan and the chosen method.
// submitVerb: 'Assinar' or 'Reativar'; the button adds the chosen price.
export default function SubscribeForm({ onCheckout, submitVerb = 'Assinar', initialPlan = SUGGESTED_PLAN }) {
    const [plan, setPlan] = useState(initialPlan)
    const chosen = planOf(plan)
    const [document, setDocument] = useState('')
    const [billingType, setBillingType] = useState('CREDIT_CARD')
    const [submitting, setSubmitting] = useState(false)
    const [error, setError] = useState('')
    const [documentInvalid, setDocumentInvalid] = useState(false)

    async function handleSubmit(event) {
        event.preventDefault()
        if (!isPlausibleDocument(document)) {
            setError('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).')
            setDocumentInvalid(true)
            event.currentTarget.elements.namedItem('subscribe-document')?.focus()
            return
        }
        setSubmitting(true)
        setError('')
        try {
            const result = await startCheckout({ cpfCnpj: documentDigits(document), billingType, plan })
            onCheckout({ ...result, plan })
        } catch (requestError) {
            setError(getErrorMessage(requestError, 'Não foi possível iniciar a assinatura.', CHECKOUT_ERROR_MESSAGES))
        } finally {
            setSubmitting(false)
        }
    }

    return (
        <form className="subscribe-form" onSubmit={handleSubmit} noValidate>
            <fieldset className="subscribe-form__plans">
                <legend>Plano</legend>
                {PLANS.map((option) => (
                    <PlanOption key={option.id} plan={option} checked={plan === option.id} onSelect={setPlan} />
                ))}
            </fieldset>

            <div className="subscribe-form__field">
                <label htmlFor="subscribe-document">CPF ou CNPJ do responsável</label>
                <input
                    id="subscribe-document"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="000.000.000-00"
                    value={document}
                    onChange={(event) => { setDocument(formatCpfCnpj(event.target.value)); setError(''); setDocumentInvalid(false) }}
                    aria-invalid={documentInvalid || undefined}
                    aria-describedby={documentInvalid ? 'subscribe-document-hint subscribe-error' : 'subscribe-document-hint'}
                />
                <small id="subscribe-document-hint">Usado só para emitir a cobrança.</small>
            </div>

            <fieldset className="subscribe-form__methods">
                <legend>Forma de pagamento</legend>
                {METHODS.map((method) => (
                    <label key={method.value} className="subscribe-method">
                        <input
                            type="radio"
                            name="billing-type"
                            value={method.value}
                            checked={billingType === method.value}
                            onChange={() => setBillingType(method.value)}
                        />
                        <span>
                            <strong>{method.label}</strong>
                            <small>{method.hint}</small>
                        </span>
                    </label>
                ))}
            </fieldset>

            {/* Contract summary before paying (Decreto 7.962/2013, art. 4º, I; CDC, art. 54, § 4º). */}
            <section className="subscribe-summary" aria-labelledby="subscribe-summary-title">
                <h2 id="subscribe-summary-title">Antes de assinar</h2>
                <ul>
                    <li>Plano {chosen.label.toLowerCase()}: <strong>{planPriceLabel(plan)}</strong>, sem taxa de adesão.</li>
                    <li><strong>Renova sozinho {chosen.renews}</strong> até você cancelar.</li>
                    <li>Cancele quando quiser em Configurações → Assinatura, sem multa. <strong>O {chosen.period} já pago não é devolvido</strong>, mas o acesso continua até o fim dele.</li>
                    <li>Dá para trocar de plano depois, em Configurações → Assinatura. A troca vale a partir da próxima cobrança.</li>
                    <li>Mudou de ideia? Em até <strong>7 dias</strong> da contratação devolvemos o primeiro pagamento inteiro.</li>
                    <li>Com pagamento atrasado, depois de <strong>7 dias de tolerância</strong> o painel e a página de agendamento ficam bloqueados.</li>
                </ul>
                <p>Ao assinar, você concorda com os <a href="/termos" target="_blank" rel="noopener noreferrer">Termos de Uso</a> e com a <a href="/privacidade" target="_blank" rel="noopener noreferrer">Política de Privacidade</a>.</p>
            </section>

            {error && <p className="ui-alert" id="subscribe-error" role="alert"><Icon name="alert" />{error}</p>}

            <button className="ui-button ui-button--primary ui-button--block" type="submit" disabled={submitting}>
                {submitting ? 'Gerando cobrança...' : `${submitVerb} por ${formatBrl(chosen.price)}`}
            </button>
            <p className="subscribe-form__secure">O pagamento é feito no ambiente seguro do Asaas. O NAVAL não vê os dados do seu cartão.</p>
        </form>
    )
}
