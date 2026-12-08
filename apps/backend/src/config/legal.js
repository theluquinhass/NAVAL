// Current version of each legal document the owner must accept. null = the
// document is not published yet and acceptance is not required.
// When a document is published or changes in a relevant way, first freeze it
// with `npm run legal:snapshot -- terms 2026-12-15` (in apps/frontend), then
// set the same version here: every owner is asked to accept it again on the
// next visit, the acceptance is recorded in public.legal_acceptances, and the
// contract e-mail links to /termos/versoes/<version>.
export const LEGAL_DOCUMENT_VERSIONS = Object.freeze({
    terms: '2026-12-08',
    privacy: '2026-12-08'
})

export const LEGAL_DOCUMENTS = Object.keys(LEGAL_DOCUMENT_VERSIONS)
