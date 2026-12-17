import { readFileSync } from 'node:fs'
import process from 'node:process'
import { describe, expect, it } from 'vitest'
import { BOOKING_ACCENTS } from '../../utils/bookingPage.js'

const read = (path) => readFileSync(`${process.cwd()}/src/${path}`, 'utf8')
const accentsCss = read('pages/Booking/accents.css')
const tokensCss = read('styles/tokens.css')

function tokens(css, selector) {
    const start = css.indexOf(`\n${selector} {`)
    if (start < 0) throw new Error(`Sem regra para ${selector}`)
    const body = css.slice(start, css.indexOf('}', start))
    return Object.fromEntries([...body.matchAll(/--color-([\w-]+):\s*(#[0-9A-F]{6})/gi)].map(([, name, value]) => [name, value]))
}

function luminance(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a, b) {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (light + 0.05) / (dark + 0.05)
}

const THEMES = { claro: ['', tokens(tokensCss, ':root')], escuro: [":root[data-theme='dark'] ", tokens(tokensCss, ":root[data-theme='dark']")] }

describe('cores da página de agendamento', () => {
    for (const { id, label } of BOOKING_ACCENTS.filter((accent) => accent.id)) {
        for (const [theme, [prefix, base]] of Object.entries(THEMES)) {
            it(`${label} tem contraste de texto (4,5:1) no tema ${theme}`, () => {
                const light = tokens(accentsCss, `[data-accent='${id}']`)
                const color = { ...base, ...light, ...tokens(accentsCss, `${prefix}[data-accent='${id}']`) }
                const pairs = [
                    ['primary', 'surface'], ['primary', 'background'], ['primary', 'primary-soft'],
                    ['on-primary', 'primary'], ['on-primary', 'primary-hover'],
                    ['foreground', 'primary-soft'], ['muted', 'primary-soft'], ['rail-accent', 'rail']
                ]
                for (const [text, background] of pairs) {
                    expect(contrast(color[text], color[background]), `${text} em ${background}`).toBeGreaterThanOrEqual(4.5)
                }
            })
        }
    }
})
