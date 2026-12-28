// Referral code of this visit (?ref=<code>), created in the admin panel.
// On purpose it is never written to cookies or browser storage: the Privacy
// Policy says nothing else is kept there without asking first. It lives in
// memory while the visitor browses the site and in the URL of /register.
export const REFERRAL_PARAM = 'ref'
// Same format as the check of referral_links.code.
const CODE_PATTERN = /^[a-z0-9][a-z0-9-]{2,39}$/

let visitCode = null

function codeIn(search) {
    const code = (new URLSearchParams(search).get(REFERRAL_PARAM) ?? '').trim().toLowerCase()
    return CODE_PATTERN.test(code) ? code : null
}

/** Call once when the app starts, before the router changes the address. */
export function captureReferral(search = window.location.search) {
    visitCode = codeIn(search) ?? visitCode
}

/** The code in this address or, without one, the code this visit started with. */
export function referralCodeFor(search) {
    return codeIn(search) ?? visitCode
}

/** Address to share: the landing page carrying the code. */
export function referralUrl(code, origin = window.location.origin) {
    return `${origin}/?${REFERRAL_PARAM}=${encodeURIComponent(code)}`
}
