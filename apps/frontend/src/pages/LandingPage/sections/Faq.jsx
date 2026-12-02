import { FAQ_ITEMS } from '../content.js'

export default function Faq() {
    return (
        <section id="duvidas" className="landing-section landing-faq" aria-labelledby="faq-title">
            <div className="landing-section__header landing-reveal">
                <p className="landing-eyebrow">Dúvidas frequentes</p>
                <h2 id="faq-title">Perguntas que todo barbeiro faz</h2>
            </div>
            <div className="landing-faq__list">
                {FAQ_ITEMS.map((item) => (
                    <details key={item.question} className="landing-faq__item">
                        <summary>{item.question}</summary>
                        <p>{item.answer}</p>
                    </details>
                ))}
            </div>
        </section>
    )
}
