import { useEffect, useLayoutEffect, useRef } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Accessible modal dialog: traps focus, closes on Escape and restores focus.
// Centered on desktop and shown as a bottom sheet on phones (ui.css).
export default function Dialog({ title, titleId, description, onClose, children, initialFocusRef, wide = false }) {
    const dialogRef = useRef(null)
    const keyHandlerRef = useRef(null)

    useEffect(() => {
        const previousFocus = document.activeElement
        const target = initialFocusRef?.current ?? dialogRef.current?.querySelector(FOCUSABLE)
        target?.focus()
        return () => { previousFocus?.focus?.() }
    }, [initialFocusRef])

    useLayoutEffect(() => {
        keyHandlerRef.current = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault()
                onClose()
                return
            }
            if (event.key !== 'Tab') return
            const focusable = [...(dialogRef.current?.querySelectorAll(FOCUSABLE) ?? [])]
            if (focusable.length === 0) return
            const first = focusable[0]
            const last = focusable[focusable.length - 1]
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault()
                last.focus()
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault()
                first.focus()
            }
        }
    })

    useEffect(() => {
        const dialog = dialogRef.current
        const listener = (event) => keyHandlerRef.current?.(event)
        dialog?.addEventListener('keydown', listener)
        return () => dialog?.removeEventListener('keydown', listener)
    }, [])

    return (
        <div className="ui-dialog-backdrop">
            <div
                ref={dialogRef}
                className={`ui-dialog${wide ? ' ui-dialog--wide' : ''}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
            >
                <div className="ui-dialog__header">
                    <h2 id={titleId}>{title}</h2>
                    <button type="button" className="ui-dialog__close" aria-label="Fechar" onClick={onClose}>×</button>
                </div>
                {description && <p>{description}</p>}
                {children}
            </div>
        </div>
    )
}
