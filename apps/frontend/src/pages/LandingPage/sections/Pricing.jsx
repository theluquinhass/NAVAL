import { Link } from 'react-router-dom'
import Icon from '../../../components/ui/Icon.jsx'
import { PLANS, SIGNUP_TRIAL_DAYS, SIGNUP_TRIAL_LABEL, formatBrl, planMonthlyLabel } from '../../../utils/billing.js'
import { PLAN_FEATURES } from '../content.js'

export default function Pricing() {
    return (
        <section id="precos" className="landing-section landing-pricing" aria-labelledby="pricing-title">
            <div className="landing-section__header landing-reveal">
                <p className="landing-eyebrow">Preços</p>
                <h2 id="pricing-title">Tudo incluído, você escolhe como pagar</h2>
                <p className="landing-section__lead">
                    Sem taxa por agendamento e sem limite de clientes. Os primeiros {SIGNUP_TRIAL_DAYS} dias são grátis e não pedem cartão; depois, pague por mês, por semestre ou por ano: quanto mais longo, mais barato fica o mês.
                </p>
            </div>

            <article className="landing-plan landing-reveal" aria-labelledby="plan-title">
                <div className="landing-plan__head">
                    <p className="landing-badge landing-plan__trial"><Icon name="check" />{SIGNUP_TRIAL_LABEL}</p>
                    <h3 id="plan-title">Plano NAVAL</h3>
                    <ul className="landing-plan__options">
                        {PLANS.map((plan) => (
                            <li key={plan.id} className={plan.highlight ? 'landing-plan__option landing-plan__option--highlight' : 'landing-plan__option'}>
                                <span className="landing-plan__option-name">
                                    {plan.label}
                                    {plan.highlight && <small>{plan.highlight}</small>}
                                </span>
                                <span className="landing-plan__price">
                                    {formatBrl(plan.price)}<span>/{plan.period}</span>
                                </span>
                                {plan.months > 1 && <span className="landing-plan__monthly">{planMonthlyLabel(plan.id)} · {plan.deal}</span>}
                            </li>
                        ))}
                    </ul>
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
