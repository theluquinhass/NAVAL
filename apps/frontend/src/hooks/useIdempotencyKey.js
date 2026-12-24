import { useRef, useState } from 'react'
import { newIdempotencyKey } from '../utils/dashboard.js'

/**
 * One key per record. A retry after a failure resends the same key, so a
 * request that reached the server but lost its response is not saved twice.
 * Changing a field that defines the record (`identityFields`) after a send
 * makes it a new record with a new key; the server refuses a known key that
 * arrives with other data (IDEMPOTENCY_KEY_REUSED), so the new values are
 * never dropped in silence.
 */
export function useIdempotencyKey(identityFields) {
    const [key, setKey] = useState(() => newIdempotencyKey())
    const sent = useRef(false)

    function renew() {
        sent.current = false
        setKey(newIdempotencyKey())
    }

    return {
        key,
        markSent() { sent.current = true },
        saved: renew,
        fieldChanged(name) {
            if (sent.current && identityFields.includes(name)) renew()
        }
    }
}
