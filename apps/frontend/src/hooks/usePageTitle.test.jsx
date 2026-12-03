// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { dashboardPageTitle, usePageTitle } from './usePageTitle.js'

function Page({ title }) {
    usePageTitle(title)
    return null
}

describe('título da aba', () => {
    it('mostra a página e o NAVAL, e devolve o título anterior ao sair', () => {
        document.title = 'Antes'
        const { rerender, unmount } = render(<Page title="Agenda" />)
        expect(document.title).toBe('Agenda · NAVAL')
        rerender(<Page title="Clientes" />)
        expect(document.title).toBe('Clientes · NAVAL')
        unmount()
        expect(document.title).toBe('Antes')
    })

    it('sem título usa o nome padrão do NAVAL', () => {
        render(<Page title="" />)
        expect(document.title).toBe('NAVAL — Gestão e agendamento online para barbearias')
    })

    it('nomeia as seções do painel pelo endereço', () => {
        expect(dashboardPageTitle('/dashboard')).toBe('Início')
        expect(dashboardPageTitle('/dashboard/agenda')).toBe('Agenda')
        expect(dashboardPageTitle('/dashboard/products/movements')).toBe('Movimentações')
        expect(dashboardPageTitle('/dashboard/settings')).toBe('Configurações')
        expect(dashboardPageTitle('/dashboard/qualquer')).toBe('Painel')
    })
})
