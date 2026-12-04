// Current version of each legal document the owner must accept. null = the
// document is not published yet and acceptance is not required.
// When a document is published or changes in a relevant way, set its version
// here (e.g. '2026-12-15'): every owner is asked to accept it again on the
// next visit, and the acceptance is recorded in public.legal_acceptances.
export const LEGAL_DOCUMENT_VERSIONS = Object.freeze({
    terms: null,
    privacy: null
})

export const LEGAL_DOCUMENTS = Object.keys(LEGAL_DOCUMENT_VERSIONS)
