import Faq from './sections/Faq.jsx'
import Features from './sections/Features.jsx'
import FinalCta from './sections/FinalCta.jsx'
import Hero from './sections/Hero.jsx'
import HowItWorks from './sections/HowItWorks.jsx'
import Pricing from './sections/Pricing.jsx'
import SiteFooter from './sections/SiteFooter.jsx'
import SiteHeader from './sections/SiteHeader.jsx'
import TrustBar from './sections/TrustBar.jsx'
import './landing.css'
import './sections.css'

export default function LandingPage() {
    return (
        <div className="landing">
            <a className="landing-skip" href="#conteudo">Pular para o conteúdo</a>
            <SiteHeader />
            <main id="conteudo">
                <Hero />
                <TrustBar />
                <Features />
                <HowItWorks />
                <Pricing />
                <Faq />
                <FinalCta />
            </main>
            <SiteFooter />
        </div>
    )
}
