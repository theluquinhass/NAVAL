import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import LandingPage from './index.jsx'
import { DEMO_TAKEN_SLOTS, FAQ_ITEMS } from './content.js'

function renderLanding() {
    return render(<MemoryRouter><LandingPage /></MemoryRouter>)
}

function getDemoForm() {
    return screen.getByRole('form', { name: 'Demonstração de agendamento' })
}

describe('LandingPage', () => {
    it('links the terms and privacy policy in the footer', () => {
        renderLanding()
        const legal = screen.getByRole('navigation', { name: 'Legal' })
        expect(within(legal).getByRole('link', { name: 'Termos de Uso' }).getAttribute('href')).toBe('/termos')
        expect(within(legal).getByRole('link', { name: 'Política de Privacidade' }).getAttribute('href')).toBe('/privacidade')
    })

    it('renders the hero with sign-up and login links', () => {
        renderLanding()

        expect(screen.getByRole('heading', { level: 1, name: /Sua cadeira cheia/ })).toBeTruthy()
        const signUpLinks = screen.getAllByRole('link', { name: /Criar minha barbearia/ })
        expect(signUpLinks.length).toBeGreaterThan(0)
        signUpLinks.forEach((link) => expect(link.getAttribute('href')).toBe('/register'))
        expect(screen.getAllByRole('link', { name: 'Entrar' })[0].getAttribute('href')).toBe('/login')
    })

    it('mostra a oferta de 30 dias grátis sem cartão e as condições depois do teste', () => {
        renderLanding()

        expect(screen.getByRole('link', { name: /Testar 30 dias grátis/ }).getAttribute('href')).toBe('/register')
        expect(screen.getByRole('link', { name: /Começar meus 30 dias grátis/ }).getAttribute('href')).toBe('/register')
        expect(screen.getAllByText('30 dias grátis, sem cartão').length).toBeGreaterThan(0)
        expect(screen.getByText('No fim do teste, nada é cobrado sozinho: você escolhe se assina.')).toBeTruthy()
        expect(screen.getByText('Depois, a partir de R$ 26,25/mês')).toBeTruthy()
        expect(screen.getByText('Como funciona o teste grátis?')).toBeTruthy()
        expect(screen.getByRole('link', { name: 'Testar grátis' }).getAttribute('href')).toBe('/register')
        expect(screen.getByRole('link', { name: /Começar meu teste grátis/ }).getAttribute('href')).toBe('/register')
        expect(screen.getByRole('heading', { name: 'Crie sua conta grátis' })).toBeTruthy()
    })

    it('opens the mobile menu and closes it with Escape', () => {
        renderLanding()
        const toggle = screen.getByRole('button', { name: 'Abrir menu' })

        fireEvent.click(toggle)
        expect(toggle.getAttribute('aria-expanded')).toBe('true')
        expect(toggle.getAttribute('aria-label')).toBe('Fechar menu')

        act(() => { fireEvent.keyDown(document, { key: 'Escape' }) })
        expect(toggle.getAttribute('aria-expanded')).toBe('false')
    })

    it('closes the mobile menu when a section link is chosen', () => {
        renderLanding()
        const toggle = screen.getByRole('button', { name: 'Abrir menu' })
        fireEvent.click(toggle)

        const sectionNav = screen.getByRole('navigation', { name: 'Seções da página' })
        fireEvent.click(within(sectionNav).getByRole('link', { name: 'Preços' }))

        expect(toggle.getAttribute('aria-expanded')).toBe('false')
    })

    it('keeps the demo confirm button disabled until a slot is chosen and blocks taken slots', () => {
        renderLanding()
        const form = getDemoForm()
        const submit = within(form).getByRole('button', { name: 'Escolha um horário' })
        expect(submit.disabled).toBe(true)

        const takenSlot = DEMO_TAKEN_SLOTS.qua[0]
        // jsdom 31 drops the space before the hidden "(ocupado)"; browsers keep it.
        expect(within(form).getByRole('radio', { name: new RegExp(`^${takenSlot}\\s*\\(ocupado\\)$`) }).disabled).toBe(true)
    })

    it('books a demo slot, shows the confirmation and the barber notification, then resets', () => {
        renderLanding()
        const form = getDemoForm()

        fireEvent.click(within(form).getByRole('radio', { name: /Corte \+ barba/ }))
        fireEvent.click(within(form).getByRole('radio', { name: 'Sexta-feira' }))
        fireEvent.click(within(form).getByRole('radio', { name: '09:00' }))
        fireEvent.click(within(form).getByRole('button', { name: 'Confirmar 09:00 · R$ 55,00' }))

        expect(screen.getByRole('heading', { name: 'Horário reservado!' })).toBeTruthy()
        const toast = screen.getByRole('status')
        expect(toast.textContent).toContain('Novo agendamento')
        expect(toast.textContent).toContain('Sexta-feira, 09:00 · Corte + barba')

        fireEvent.click(screen.getByRole('button', { name: 'Fazer outra reserva' }))
        expect(within(getDemoForm()).getByRole('button', { name: 'Escolha um horário' })).toBeTruthy()
        expect(screen.getByRole('status').textContent).toBe('')
    })

    it('clears the chosen slot when the day changes', () => {
        renderLanding()
        const form = getDemoForm()

        fireEvent.click(within(form).getByRole('radio', { name: '11:00' }))
        expect(within(form).getByRole('button', { name: /Confirmar 11:00/ })).toBeTruthy()

        fireEvent.click(within(form).getByRole('radio', { name: 'Sábado' }))
        expect(within(form).getByRole('button', { name: 'Escolha um horário' }).disabled).toBe(true)
    })

    it('shows the subscription price and every FAQ question', () => {
        renderLanding()
        const plans = within(screen.getByRole('list', { name: 'Planos do NAVAL' })).getAllByRole('listitem')

        expect(plans.map((card) => card.getAttribute('aria-labelledby'))).toEqual(['plan-monthly-title', 'plan-semiannual-title', 'plan-yearly-title'])
        expect(plans[0].textContent).toContain('R$ 35,00/mês')
        expect(plans[1].textContent).toContain('R$ 175,00/semestre')
        expect(plans[1].textContent).toContain('Mais escolhido')
        expect(plans[1].textContent).toContain('economize R$ 35,00')
        expect(plans[2].textContent).toContain('R$ 315,00/ano')
        expect(plans[2].textContent).toContain('R$ 26,25/mês')
        expect(plans[2].textContent).toContain('economize R$ 105,00')
        // Every card leads to the free trial, with the plan in the link name.
        expect(within(plans[2]).getByRole('link', { name: 'Testar grátis — plano anual' }).getAttribute('href')).toBe('/register')
        expect(screen.getByRole('heading', { name: 'Incluído em todos os planos' })).toBeTruthy()
        FAQ_ITEMS.forEach((item) => expect(screen.getByText(item.question)).toBeTruthy())
    })
})
