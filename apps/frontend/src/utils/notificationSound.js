// Short two-note chime made with Web Audio (no audio file to download).
// Browsers only allow sound after the person has interacted with the page,
// so a failure here is expected and silent.
export function playNotificationSound() {
    try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext
        if (!AudioContextClass) return
        const context = new AudioContextClass()
        const notes = [[880, 0], [1320, 0.16]]
        for (const [frequency, delay] of notes) {
            const oscillator = context.createOscillator()
            const gain = context.createGain()
            const start = context.currentTime + delay
            oscillator.type = 'sine'
            oscillator.frequency.value = frequency
            gain.gain.setValueAtTime(0.0001, start)
            gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02)
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35)
            oscillator.connect(gain).connect(context.destination)
            oscillator.start(start)
            oscillator.stop(start + 0.4)
        }
        setTimeout(() => { context.close().catch(() => {}) }, 1000)
    } catch {
        // No sound available: the on-screen notice still shows.
    }
}
