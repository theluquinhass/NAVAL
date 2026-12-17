import { useState } from 'react'
import { bookingImageUrl } from '../../utils/bookingPage.js'

const INTRO = 'Escolha o serviço, o dia e o horário. Leva menos de um minuto e não precisa ligar.'

// A photo that fails to load disappears instead of showing a broken image.
function Photo({ src, className, fallback = null }) {
    const [failedSrc, setFailedSrc] = useState('')
    if (!src || failedSrc === src) return fallback
    return <img className={className} src={src} alt="" onError={() => setFailedSrc(src)} />
}

/** Top of the booking page, also used as the preview in the owner's settings. */
export default function BookingHero({ name, page, showIntro = true, preview = false }) {
    const Title = preview ? 'p' : 'h1'
    return (
        <header className="booking__hero">
            <Photo className="booking__cover" src={bookingImageUrl(page?.coverPath)} />
            <span className="booking__brand">
                <Photo
                    className="booking__logo"
                    src={bookingImageUrl(page?.logoPath)}
                    fallback={<span className="booking__mark" aria-hidden="true">N</span>}
                />
                Agendamento online
            </span>
            <Title className="booking__title">{name || 'Agende seu horário'}</Title>
            {showIntro && <p className="booking__intro">{page?.welcomeMessage || INTRO}</p>}
        </header>
    )
}
