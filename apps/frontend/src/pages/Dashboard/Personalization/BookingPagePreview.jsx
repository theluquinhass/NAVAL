import BookingHero from '../../Booking/BookingHero.jsx'
import { bookingImageUrl } from '../../../utils/bookingPage.js'
import '../../Booking/booking.css'

/** How customers see the link on WhatsApp and the top of the booking page. */
export default function BookingPagePreview({ name, slug, page }) {
    return (
        <div className="page-preview">
            <section aria-labelledby="preview-link-title">
                <h3 id="preview-link-title">Link no WhatsApp</h3>
                <div className="page-preview__link">
                    <img src={bookingImageUrl(page.coverPath) || '/og-image.png'} alt={page.coverPath ? 'Sua foto de capa' : 'Imagem padrão do NAVAL'} />
                    <strong>Agende na {name}</strong>
                    <small>Escolha o serviço e o horário e agende online na {name}, 24 horas por dia.</small>
                    <small>{window.location.host}/book/{slug}</small>
                </div>
            </section>
            <section aria-labelledby="preview-page-title">
                <h3 id="preview-page-title">Topo da sua página</h3>
                <div className="page-preview__page" data-accent={page.accent || undefined}>
                    <BookingHero name={name} page={page} preview />
                    <span className="page-preview__button">Confirmar agendamento</span>
                </div>
            </section>
        </div>
    )
}
