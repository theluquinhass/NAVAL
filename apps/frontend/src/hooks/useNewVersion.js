import { useEffect, useState } from 'react'

export const VERSION_CHECK_INTERVAL_MS = 5 * 60 * 1000
// Written by the build (vite.config.js); empty in development and tests.
export const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? ''

/**
 * True once the server publishes a build different from the one running in
 * this tab (checked every few minutes and when the tab becomes visible).
 * @param {string} [current] version of the running build
 */
export function useNewVersion(current = APP_VERSION) {
    const [available, setAvailable] = useState(false)

    useEffect(() => {
        if (!current || available) return undefined
        let active = true

        async function check() {
            try {
                const response = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
                if (!response.ok) return
                const { version } = await response.json()
                if (active && version && version !== current) setAvailable(true)
            } catch {
                // Offline or no version file: try again later.
            }
        }

        function onVisible() {
            if (document.visibilityState !== 'hidden') check()
        }

        const timer = setInterval(check, VERSION_CHECK_INTERVAL_MS)
        document.addEventListener('visibilitychange', onVisible)
        return () => {
            active = false
            clearInterval(timer)
            document.removeEventListener('visibilitychange', onVisible)
        }
    }, [current, available])

    return available
}
