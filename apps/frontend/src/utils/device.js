export function isIos(nav = navigator) {
    return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
}

export function isAndroid(nav = navigator) {
    return /Android/.test(nav.userAgent)
}

/** Running from the home screen icon, not in a browser tab. */
export function isStandalone(win = window) {
    return Boolean(win.matchMedia?.('(display-mode: standalone)').matches || win.navigator?.standalone)
}

/** Browser embedded in another app (Instagram, Facebook...): it cannot install. */
export function isInAppBrowser(nav = navigator) {
    return /Instagram|FBAN|FBAV|FB_IAB|WhatsApp|TikTok|musical_ly|BytedanceWebview|; wv\)/.test(nav.userAgent)
}
