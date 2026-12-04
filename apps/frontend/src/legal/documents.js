import termsSource from './termos.md?raw'
import dataProcessingSource from './tratamento-de-dados.md?raw'
import privacySource from './privacidade.md?raw'
import bookingNoticeSource from './aviso-agendamento.md?raw'

// Public legal pages. `acceptance` is the document id the owner accepts in
// the panel (backend: apps/backend/src/config/legal.js). Its version there
// decides whether the page is in force or still a draft ("minuta").
export const LEGAL_PAGES = [
    { id: 'terms', path: '/termos', title: 'Termos de Uso', acceptance: 'terms', source: termsSource },
    { id: 'data-processing', path: '/termos/tratamento-de-dados', title: 'Anexo de Tratamento de Dados', acceptance: 'terms', source: dataProcessingSource },
    { id: 'privacy', path: '/privacidade', title: 'Política de Privacidade', acceptance: 'privacy', source: privacySource },
    { id: 'booking-notice', path: '/privacidade/agendamento', title: 'Seus dados no agendamento', acceptance: 'privacy', source: bookingNoticeSource }
]

export const BOOKING_NOTICE_PATH = '/privacidade/agendamento'
