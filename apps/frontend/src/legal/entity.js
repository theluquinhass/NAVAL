import { planTermsLabel } from '../utils/billing.js'
import { SUPPORT_WHATSAPP_NUMBER } from '../utils/support.js'

// Who supplies NAVAL (Decreto 7.962/2013, art. 2º: name, CPF or CNPJ,
// physical and electronic address). NAVAL is run by a natural person for now.
// Fill these in before publishing the legal pages; while a value is null the
// documents show "[PREENCHER: ...]" and the footer hides the identification.
export const PROVIDER = Object.freeze({
    name: 'Lucas Caetano Salustio Ferreira', // nome completo do responsável
    document: '123.801.404-64', // CPF (ou CNPJ, se abrir MEI/empresa)
    address: 'Rua José Roque, 438, Parelhas/RN', // endereço físico (pode ser comercial ou virtual; ver diagnóstico, achado 18)
    email: 'contato@appnaval.com', // e-mail de atendimento
    privacyEmail: 'contato@appnaval.com' // canal de privacidade (LGPD, art. 41); pode ser o mesmo e-mail
})

const PLACEHOLDERS = {
    'fornecedor.nome': 'nome completo do responsável pelo NAVAL',
    'fornecedor.documento': 'CPF do responsável (ou CNPJ)',
    'fornecedor.endereco': 'endereço físico',
    'fornecedor.email': 'e-mail de atendimento',
    'fornecedor.emailPrivacidade': 'e-mail do canal de privacidade'
}

function formatWhatsapp(number) {
    const digits = number.replace(/\D/g, '').replace(/^55/, '')
    return digits.length === 11 ? `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}` : number
}

/** Values the legal documents use as {{token}}; missing ones become [PREENCHER: ...]. */
export function legalTokens(provider = PROVIDER) {
    const values = {
        'fornecedor.nome': provider.name,
        'fornecedor.documento': provider.document,
        'fornecedor.endereco': provider.address,
        'fornecedor.email': provider.email,
        'fornecedor.emailPrivacidade': provider.privacyEmail ?? provider.email,
        'plano.mensal': planTermsLabel('monthly'),
        'plano.semestral': planTermsLabel('semiannual'),
        'plano.anual': planTermsLabel('yearly'),
        'suporte.whatsapp': formatWhatsapp(SUPPORT_WHATSAPP_NUMBER)
    }
    return Object.fromEntries(Object.entries(values).map(([key, value]) => [
        key,
        value || `[PREENCHER: ${PLACEHOLDERS[key] ?? key}]`
    ]))
}

/** True when every identification item required by the decree is filled in. */
export function isProviderComplete(provider = PROVIDER) {
    return Boolean(provider.name && provider.document && provider.address && provider.email)
}

export function fillTokens(text, tokens = legalTokens()) {
    return text.replace(/\{\{([a-zA-Z.]+)\}\}/g, (match, key) => tokens[key] ?? match)
}
