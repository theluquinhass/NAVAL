import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateAccountDeletion } from '../src/validation/accountValidation.js'

test('exclusão de conta só com a palavra EXCLUIR, sem campos extras', () => {
    assert.deepEqual(validateAccountDeletion({ confirmation: ' excluir ' }), { confirmed: true })
    assert.match(validateAccountDeletion(null).error, /Confirme/)
    assert.match(validateAccountDeletion([]).error, /Confirme/)
    assert.match(validateAccountDeletion({ confirmation: 'apagar' }).error, /EXCLUIR/)
    assert.match(validateAccountDeletion({ confirmation: 'EXCLUIR', userId: 'x' }).error, /não permitidos/)
})
