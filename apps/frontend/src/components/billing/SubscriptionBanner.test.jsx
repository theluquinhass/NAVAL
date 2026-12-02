// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProfileContext } from '../../contexts/profileContext.js'
import SubscriptionBanner from './SubscriptionBanner.jsx'

function renderBanner(billing) {
    return render(
        <MemoryRouter>
            <ProfileContext.Provider value={{ profile: {}, billing }}>
                <SubscriptionBanner />
            </ProfileContext.Provider>
        </MemoryRouter>
    )
}

afterEach(() => vi.useRealTimers())

describe('Faixa de assinatura', () => {
    it('no teste grátis mostra quantos dias faltam e o link para assinar', () => {
        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(new Date('2026-12-02T15:00:00Z'))
        renderBanner({ status: 'trial', hasAccess: true, currentPeriodEnd: '2027-01-01' })

        const banner = screen.getByRole('status')
        expect(banner.textContent).toContain('Teste grátis: faltam 30 dias (até 01/01/2027).')
        expect(banner.className).not.toContain('billing-banner--warning')
        expect(screen.getByRole('link', { name: 'Assinar agora' }).getAttribute('href')).toBe('/dashboard/settings?tab=billing')
    })

    it('fica em alerta nos últimos 7 dias e no último dia', () => {
        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(new Date('2026-12-02T15:00:00Z'))
        const { unmount } = renderBanner({ status: 'trial', hasAccess: true, currentPeriodEnd: '2026-12-03' })
        expect(screen.getByRole('status').textContent).toContain('Teste grátis: falta 1 dia (até 03/12/2026).')
        expect(screen.getByRole('status').className).toContain('billing-banner--warning')
        unmount()

        renderBanner({ status: 'trial', hasAccess: true, currentPeriodEnd: '2026-12-02' })
        expect(screen.getByRole('status').textContent).toContain('Hoje é o último dia do seu teste grátis.')
    })

    it('não aparece para assinatura ativa nem para teste vencido', () => {
        const { container, unmount } = renderBanner({ status: 'active', hasAccess: true, currentPeriodEnd: '2027-01-01' })
        expect(container.textContent).toBe('')
        unmount()
        const expired = renderBanner({ status: 'trial', hasAccess: false, currentPeriodEnd: '2026-01-01' })
        expect(expired.container.textContent).toBe('')
    })

    it('continua avisando o atraso dentro da carência', () => {
        renderBanner({ status: 'past_due', hasAccess: true })
        expect(screen.getByRole('status').textContent).toContain('em atraso')
    })
})
