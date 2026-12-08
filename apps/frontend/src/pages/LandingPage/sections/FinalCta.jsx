import { Link } from 'react-router-dom'
import Icon from '../../../components/ui/Icon.jsx'

export default function FinalCta() {
    return (
        <section className="landing-final" aria-labelledby="final-title">
            <div className="landing-final__inner landing-reveal">
                <h2 id="final-title">Pronto para deixar a agenda cheia e organizada?</h2>
                <p>Crie a conta, cadastre seus serviços e mande o link para os clientes ainda hoje. Os primeiros 30 dias são grátis, sem cartão.</p>
                <div className="landing-hero__actions">
                    <Link className="ui-button ui-button--primary landing-cta" to="/register">Criar minha barbearia<Icon name="arrowRight" /></Link>
                    <Link className="ui-button landing-cta landing-final__secondary" to="/login">Já tenho conta</Link>
                </div>
            </div>
        </section>
    )
}
