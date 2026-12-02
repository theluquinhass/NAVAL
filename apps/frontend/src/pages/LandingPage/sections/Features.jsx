import Icon from '../../../components/ui/Icon.jsx'
import { FEATURE_GROUPS } from '../content.js'

export default function Features() {
    return (
        <section id="recursos" className="landing-section" aria-labelledby="features-title">
            <div className="landing-section__header landing-reveal">
                <p className="landing-eyebrow">Recursos</p>
                <h2 id="features-title">Tudo o que a barbearia precisa, em um só lugar</h2>
                <p className="landing-section__lead">Menos papel, menos mensagem perdida e mais tempo para atender.</p>
            </div>

            <div className="landing-features">
                {FEATURE_GROUPS.map((group) => (
                    <article key={group.id} className="landing-feature-group landing-reveal" aria-labelledby={`feature-${group.id}`}>
                        <div className="landing-feature-group__intro">
                            <p className="landing-eyebrow">{group.eyebrow}</p>
                            <h3 id={`feature-${group.id}`}>{group.title}</h3>
                            <p>{group.text}</p>
                        </div>
                        <ul className="landing-feature-group__items">
                            {group.items.map((item) => (
                                <li key={item.title}>
                                    <span className="landing-icon-tile"><Icon name={item.icon} /></span>
                                    <span>
                                        <h4>{item.title}</h4>
                                        <p>{item.text}</p>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </article>
                ))}
            </div>
        </section>
    )
}
