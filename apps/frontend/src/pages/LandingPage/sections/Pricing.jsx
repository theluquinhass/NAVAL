import { Link } from 'react-router-dom'
import Icon from '../../../components/ui/Icon.jsx'
import { PLANS, SIGNUP_TRIAL_DAYS, SIGNUP_TRIAL_LABEL, formatBrl, planMonthlyLabel, planSavings } from '../../../utils/billing.js'
import { PLAN_FEATURES } from '../content.js'

// How each plan is charged, in the words a barber uses.
const BILLED = {
    monthly: 'Cobrado todo mês',
    semiannual: 'Cobrado a cada 6 meses',
    yearly: 'Cobrado uma vez por ano'
}

function PlanCard({ plan }) {
    const featured = Boolean(plan.highlight)
    const savings = planSavings(plan.id)
    const titleId = `plan-${plan.id}-title`
    return (
        <li className={featured ? 'landing-price-card landing-price-card--featured' : 'landing-price-card'} aria-labelledby={titleId}>
            {featured && <p className="landing-price-card__flag"><Icon name="check" />{plan.highlight}</p>}
            <h3 id={titleId}>{plan.label}</h3>
            <p className="landing-price-card__billed">{BILLED[plan.id]}</p>
            <p className="landing-price-card__price">
                {formatBrl(plan.price)}<span>/{plan.period}</span>
            </p>
            {plan.months > 1 ? (
                <>
                    <p className="landing-price-card__monthly">Sai por <strong>{planMonthlyLabel(plan.id)}</strong></p>
                    <p className="landing-price-card__deal">{plan.deal} · economize {formatBrl(savings)}</p>
                </>
            ) : (
                <>
                    <p className="landing-price-card__monthly">Pague mês a mês</p>
                    <p className="landing-price-card__deal landing-price-card__deal--plain">Sem compromisso de prazo</p>
                </>
            )}
            <Link
                className={`ui-button ui-button--block landing-cta ${featured ? 'landing-price-card__cta--featured' : 'ui-button--secondary'}`}
                to="/register"
                aria-label={`Testar grátis — plano ${plan.label.toLowerCase()}`}
            >
                Testar grátis<Icon name="arrowRight" />
            </Link>
        </li>
    )
}

export default function Pricing() {
    return (
        <section id="precos" className="landing-section landing-pricing" aria-labelledby="pricing-title">
            <div className="landing-section__header landing-pricing__header landing-reveal">
                <p className="landing-eyebrow">Preços</p>
                <h2 id="pricing-title">Tudo incluído, você escolhe como pagar</h2>
                <p className="landing-section__lead">
                    Sem taxa por agendamento e sem limite de clientes. Quanto mais longo o plano, mais barato fica o mês.
                </p>
                <p className="landing-badge landing-pricing__trial"><Icon name="check" />{SIGNUP_TRIAL_LABEL}</p>
            </div>

            <ul className="landing-pricing__plans landing-reveal" aria-label="Planos do NAVAL">
                {PLANS.map((plan) => <PlanCard key={plan.id} plan={plan} />)}
            </ul>

            <div className="landing-pricing__included landing-reveal">
                <h3>Incluído em todos os planos</h3>
                <ul className="landing-pricing__features">
                    {PLAN_FEATURES.map((feature) => (
                        <li key={feature}><Icon name="check" />{feature}</li>
                    ))}
                </ul>
                <div className="landing-pricing__terms">
                    <p>No fim do teste, nada é cobrado sozinho: você escolhe se assina.</p>
                    <p>PIX ou cartão · sem fidelidade · cancele quando quiser</p>
                </div>
                <Link className="ui-button ui-button--primary landing-cta landing-pricing__cta" to="/register">
                    Começar meus {SIGNUP_TRIAL_DAYS} dias grátis<Icon name="arrowRight" />
                </Link>
            </div>
        </section>
    )
}
