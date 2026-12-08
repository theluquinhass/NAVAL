import { Link } from 'react-router-dom'
import Icon from '../../../components/ui/Icon.jsx'
import { STEPS } from '../content.js'

export default function HowItWorks() {
    return (
        <section id="como-funciona" className="landing-band" aria-labelledby="steps-title">
            <div className="landing-band__inner">
                <div className="landing-section__header landing-reveal">
                    <p className="landing-eyebrow">Como funciona</p>
                    <h2 id="steps-title">Pronto para receber agendamentos em três passos</h2>
                </div>
                <ol className="landing-steps">
                    {STEPS.map((step, index) => (
                        <li key={step.title} className="landing-reveal">
                            <span className="landing-steps__number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                            <h3>{step.title}</h3>
                            <p>{step.text}</p>
                        </li>
                    ))}
                </ol>
                <Link className="ui-button ui-button--primary landing-cta" to="/register">Começar meu teste grátis<Icon name="arrowRight" /></Link>
            </div>
        </section>
    )
}
