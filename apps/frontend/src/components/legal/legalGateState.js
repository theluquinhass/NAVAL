export const LEGAL_DOCUMENT_LINKS = {
    terms: { label: 'Termos de Uso', path: '/termos' },
    privacy: { label: 'Política de Privacidade', path: '/privacidade' }
}

// Users already cleared in this tab, so moving between pages does not refetch.
export const clearedUsers = new Set()

export function resetLegalGateCache() {
    clearedUsers.clear()
}
