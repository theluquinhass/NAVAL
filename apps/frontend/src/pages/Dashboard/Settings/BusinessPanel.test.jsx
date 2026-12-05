// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProfileContext } from '../../../contexts/profileContext.js'

vi.mock('../../../services/profileApi.js', () => ({
    updateProfile: vi.fn()
}))

const profileApi = await import('../../../services/profileApi.js')
const { default: BusinessPanel } = await import('./BusinessPanel.jsx')

const PROFILE = {
    barberName: 'José', name: 'Barbearia do Zé', phone: '(84) 99999-0000',
    slug: 'barbearia-do-ze', sellsProducts: false
}

function renderPanel(profile = PROFILE) {
    const setProfile = vi.fn()
    const refreshProfile = vi.fn().mockResolvedValue()
    render(
        <ProfileContext.Provider value={{ profile, setProfile, refreshProfile }}>
            <BusinessPanel activeTab="business" />
        </ProfileContext.Provider>
    )
    return { setProfile, refreshProfile }
}

function change(label, value) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function submit() {
    fireEvent.submit(screen.getByRole('button', { name: 'Salvar dados' }).closest('form'))
}

afterEach(() => {
    vi.clearAllMocks()
})

describe('Configurações – Dados do negócio', () => {
    it('preenche o formulário com o perfil atual', () => {
        renderPanel()

        expect(screen.getByLabelText('Nome do barbeiro').value).toBe('José')
        expect(screen.getByLabelText('Nome da barbearia').value).toBe('Barbearia do Zé')
        expect(screen.getByLabelText('Telefone').value).toBe('(84) 99999-0000')
        expect(screen.getByLabelText(/^Endereço da sua página/).value).toBe('barbearia-do-ze')
        expect(screen.getByRole('checkbox', { name: /Vendo produtos/ }).checked).toBe(false)
    })

    it('acompanha o nome no endereço enquanto o endereço não foi personalizado', () => {
        renderPanel()

        change('Nome da barbearia', 'Navalha de Ouro')
        expect(screen.getByLabelText(/^Endereço da sua página/).value).toBe('navalha-de-ouro')
        expect(screen.getByText(/\/book\/navalha-de-ouro/)).toBeTruthy()
        expect(screen.getByText(/salve para aplicar/)).toBeTruthy()
    })

    it('não sobrescreve um endereço personalizado ao mudar o nome', () => {
        renderPanel()

        change(/^Endereço da sua página/, 'ze-cortes')
        change('Nome da barbearia', 'Navalha de Ouro')

        expect(screen.getByLabelText(/^Endereço da sua página/).value).toBe('ze-cortes')
    })

    it('normaliza o endereço ao sair do campo', () => {
        renderPanel()

        const slug = screen.getByLabelText(/^Endereço da sua página/)
        change(/^Endereço da sua página/, '  Zé Cortes & Cia ')
        fireEvent.blur(slug)

        expect(slug.value).toBe('ze-cortes-cia')
    })

    it('recusa endereço vazio após normalização', () => {
        renderPanel()

        change(/^Endereço da sua página/, '!!!')
        submit()

        expect(screen.getByRole('alert').textContent).toBe('Informe um endereço de perfil válido.')
        expect(screen.getByText('Preencha o endereço para gerar o link.')).toBeTruthy()
        expect(profileApi.updateProfile).not.toHaveBeenCalled()
    })

    it('salva os dados aparados, atualiza o perfil e confirma que os produtos ficaram visíveis', async () => {
        const updated = { ...PROFILE, name: 'Navalha de Ouro', slug: 'navalha-de-ouro', sellsProducts: true }
        profileApi.updateProfile.mockResolvedValue(updated)
        const { setProfile, refreshProfile } = renderPanel()

        change('Nome da barbearia', '  Navalha de Ouro ')
        change('Telefone', ' (84) 98888-1111 ')
        fireEvent.click(screen.getByRole('checkbox', { name: /Vendo produtos/ }))
        submit()

        expect((await screen.findByRole('status')).textContent)
            .toBe('Dados atualizados. As ferramentas de produtos estão visíveis no menu.')
        expect(profileApi.updateProfile).toHaveBeenCalledWith({
            barberName: 'José',
            name: 'Navalha de Ouro',
            phone: '(84) 98888-1111',
            slug: 'navalha-de-ouro',
            sellsProducts: true
        })
        expect(setProfile).toHaveBeenCalledWith(updated)
        expect(refreshProfile).toHaveBeenCalled()
    })

    it('informa que as ferramentas de produtos foram ocultadas ao desativar', async () => {
        profileApi.updateProfile.mockResolvedValue({ ...PROFILE, sellsProducts: false })
        renderPanel({ ...PROFILE, sellsProducts: true })

        fireEvent.click(screen.getByRole('checkbox', { name: /Vendo produtos/ }))
        submit()

        expect((await screen.findByRole('status')).textContent)
            .toBe('Dados atualizados. As ferramentas de produtos foram ocultadas do menu.')
    })

    it('ainda confirma o salvamento quando o refresh do perfil falha', async () => {
        profileApi.updateProfile.mockResolvedValue(PROFILE)
        const { refreshProfile } = renderPanel()
        refreshProfile.mockRejectedValue(new Error('offline'))

        submit()

        expect((await screen.findByRole('status')).textContent).toContain('Dados atualizados.')
    })

    it('mostra a mensagem do backend quando o endereço já está em uso', async () => {
        profileApi.updateProfile.mockRejectedValue({ response: { status: 409, data: { error: 'Esse endereço já está em uso.' } } })
        renderPanel()

        change(/^Endereço da sua página/, 'outra-barbearia')
        submit()

        expect((await screen.findByRole('alert')).textContent).toBe('Esse endereço já está em uso.')
        await waitFor(() => expect(screen.getByRole('button', { name: 'Salvar dados' }).disabled).toBe(false))
        expect(screen.getByLabelText(/^Endereço da sua página/).value).toBe('outra-barbearia')
    })
})
