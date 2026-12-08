import { Link } from 'react-router-dom'
import Icon from '../../../components/ui/Icon.jsx'
import { LOWEST_MONTHLY_LABEL, SIGNUP_TRIAL_LABEL } from '../../../utils/billing.js'
import BookingDemo from './BookingDemo.jsx'

const ASSURANCES = [SIGNUP_TRIAL_LABEL, `Depois, a partir de ${LOWEST_MONTHLY_LABEL}`, 'Sem fidelidade', 'PIX ou cartão']

export default function Hero() {
    return (
        <section id="inicio" className="landing-hero" aria-labelledby="landing-title">
            <div className="landing-hero__text">
                <p className="landing-badge"><Icon name="scissors" />Gestão completa para barbearias</p>
                <h1 id="landing-title">Sua cadeira cheia, sua agenda <em>em ordem</em>.</h1>
                <p className="landing-hero__lead">
                    Agendamento online, clientes, serviços e financeiro da sua barbearia em um só painel,
                    feito para usar no celular entre um corte e outro. Teste 30 dias grátis, sem cartão.
                </p>
                <div className="landing-hero__actions">
                    <Link className="ui-button ui-button--primary landing-cta" to="/register">
                        Testar 30 dias grátis<Icon name="arrowRight" />
                    </Link>
                    <a className="ui-button ui-button--secondary landing-cta" href="#demonstracao">Testar o agendamento</a>
                </div>
                <ul className="landing-hero__assurances">
                    {ASSURANCES.map((item) => (
                        <li key={item}><Icon name="check" />{item}</li>
                    ))}
                </ul>
            </div>
            <BookingDemo />
        </section>
    )
}
