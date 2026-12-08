import { Link } from 'react-router-dom'
import Icon from '../../../components/ui/Icon.jsx'
import { SIGNUP_TRIAL_DAYS, SIGNUP_TRIAL_LABEL, SUBSCRIPTION_PRICE_LABEL } from '../../../utils/billing.js'
import { PLAN_FEATURES } from '../content.js'

const [PRICE, PERIOD] = SUBSCRIPTION_PRICE_LABEL.split('/')

export default function Pricing() {
    return (
        <section id="precos" className="landing-section landing-pricing" aria-labelledby="pricing-title">
            <div className="landing-section__header landing-reveal">
                <p className="landing-eyebrow">Preços</p>
                <h2 id="pricing-title">Um plano, tudo incluído, sem surpresa</h2>
                <p className="landing-section__lead">
                    Sem taxa por agendamento e sem limite de clientes. Os primeiros {SIGNUP_TRIAL_DAYS} dias são grátis e não pedem cartão; depois, você paga um valor fixo por mês e usa tudo.
                </p>
            </div>

            <article className="landing-plan landing-reveal" aria-labelledby="plan-title">
                <div className="landing-plan__head">
                    <p className="landing-badge landing-plan__trial"><Icon name="check" />{SIGNUP_TRIAL_LABEL}</p>
                    <h3 id="plan-title">Plano NAVAL</h3>
                    <p className="landing-plan__price">
                        {PRICE.trim()}
                        {PERIOD && <span>/{PERIOD}</span>}
                    </p>
                    <p className="landing-plan__terms">No fim do teste, nada é cobrado sozinho: você escolhe se assina.</p>
                    <p className="landing-plan__terms">PIX ou cartão · sem fidelidade · cancele quando quiser</p>
                </div>
                <ul className="landing-plan__features">
                    {PLAN_FEATURES.map((feature) => (
                        <li key={feature}><Icon name="check" />{feature}</li>
                    ))}
                </ul>
                <Link className="ui-button ui-button--primary ui-button--block landing-cta" to="/register">
                    Começar meus {SIGNUP_TRIAL_DAYS} dias grátis<Icon name="arrowRight" />
                </Link>
            </article>
        </section>
    )
}
