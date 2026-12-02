import { TRUST_FACTS } from '../content.js'

export default function TrustBar() {
    return (
        <section className="landing-trust" aria-label="O NAVAL em números">
            <ul className="landing-trust__list">
                {TRUST_FACTS.map((fact) => (
                    <li key={fact.label}>
                        <strong>{fact.value}</strong>
                        <span>{fact.label}</span>
                    </li>
                ))}
            </ul>
        </section>
    )
}
