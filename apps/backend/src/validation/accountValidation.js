// Account deletion is irreversible: the owner types a fixed word to confirm.
export const ACCOUNT_DELETION_CONFIRMATION = 'EXCLUIR'

export function validateAccountDeletion(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'Confirme a exclusão da conta.' }
    }
    if (Object.keys(body).some((key) => key !== 'confirmation')) {
        return { error: 'O payload contém campos não permitidos.' }
    }
    if (typeof body.confirmation !== 'string' || body.confirmation.trim().toUpperCase() !== ACCOUNT_DELETION_CONFIRMATION) {
        return { error: `Digite ${ACCOUNT_DELETION_CONFIRMATION} para confirmar a exclusão da conta.` }
    }
    return { confirmed: true }
}
