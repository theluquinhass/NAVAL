import { useCallback, useEffect, useState } from 'react'
import {
    createService,
    deleteService,
    listServices,
    updateService
} from '../../../services/servicesApi.js'
import { formatMoney, getErrorMessage } from '../../../utils/dashboard.js'
import { useLatestRequest } from '../../../hooks/useLatestRequest.js'
import { useConfirm } from '../../../components/ui/feedbackContext.js'
import EmptyState from '../../../components/ui/EmptyState.jsx'
import Icon from '../../../components/ui/Icon.jsx'
import '../management.css'
import './services.css'
import { parseMoneyInput } from '../../../utils/money.js'

// Same limit as the backend (serviceValidation.js).
const MAX_SERVICE_DURATION_MINUTES = 1440

const emptyForm = { name: '', description: '', price: '', duration: '' }

export default function Services() {
    const [services, setServices] = useState([])
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [formError, setFormError] = useState('')
    const [message, setMessage] = useState('')
    const [saving, setSaving] = useState(false)
    const [editingId, setEditingId] = useState(null)
    const [form, setForm] = useState(emptyForm)
    const beginServicesRequest = useLatestRequest()
    const confirm = useConfirm()

    const loadServices = useCallback(async () => {
        const isCurrent = beginServicesRequest()
        setLoading(true)
        setLoadError('')
        try {
            const data = await listServices()
            if (isCurrent()) setServices(data)
        } catch (error) {
            if (isCurrent()) setLoadError(getErrorMessage(error, 'Não foi possível carregar os serviços.'))
        } finally {
            if (isCurrent()) setLoading(false)
        }
    }, [beginServicesRequest])

    useEffect(() => {
        const isCurrent = beginServicesRequest()

        listServices()
            .then((data) => {
                if (isCurrent()) setServices(data)
            })
            .catch((error) => {
                if (isCurrent()) setLoadError(getErrorMessage(error, 'Não foi possível carregar os serviços.'))
            })
            .finally(() => {
                if (isCurrent()) setLoading(false)
            })
    }, [beginServicesRequest])

    function handleChange(event) {
        const { name, value } = event.target
        setForm((current) => ({ ...current, [name]: value }))
    }

    function resetForm() {
        setForm(emptyForm)
        setEditingId(null)
        setFormError('')
    }

    function startEditing(service) {
        setEditingId(service.id)
        setForm({
            name: service.name ?? '',
            description: service.description ?? '',
            price: String(service.price ?? ''),
            duration: String(service.duration ?? '')
        })
        setMessage('')
        setFormError('')
    }

    async function handleSubmit(event) {
        event.preventDefault()
        setMessage('')
        const price = parseMoneyInput(form.price)
        if (!price) {
            setFormError('Informe o preço com até duas casas decimais (ex.: 35,00).')
            return
        }
        setSaving(true)
        setFormError('')

        const payload = {
            name: form.name,
            description: form.description,
            price: Number(price),
            duration: Number(form.duration)
        }

        try {
            if (editingId) {
                await updateService(editingId, payload)
                setMessage('Serviço atualizado com sucesso.')
            } else {
                await createService(payload)
                setMessage('Serviço cadastrado com sucesso.')
            }
            resetForm()
            await loadServices()
        } catch (error) {
            setFormError(getErrorMessage(error, 'Não foi possível salvar o serviço.'))
        } finally {
            setSaving(false)
        }
    }

    async function handleDelete(service) {
        const accepted = await confirm({
            title: `Excluir "${service.name}"?`,
            message: 'O serviço deixa de aparecer na sua página de agendamento. Agendamentos já feitos não são apagados.',
            confirmLabel: 'Excluir serviço',
            tone: 'danger'
        })
        if (!accepted) return

        setMessage('')
        setFormError('')
        try {
            await deleteService(service.id)
            setMessage('Serviço excluído com sucesso.')
            if (editingId === service.id) resetForm()
            await loadServices()
        } catch (error) {
            setFormError(getErrorMessage(error, 'Não foi possível excluir o serviço.'))
        }
    }

    return (
        <main className="dashboard-management">
            <header className="dashboard-management__header">
                <p className="dashboard-eyebrow">Barbearia</p>
                <h1>Serviços</h1>
                <p>O que seus clientes podem agendar: nome, preço e duração de cada serviço aparecem na sua página de agendamento.</p>
            </header>

            <div className="services-management__grid">
            <form className="dashboard-management__panel services-management__form" onSubmit={handleSubmit}>
                <div className="dashboard-management__panel-heading"><h2>{editingId ? 'Editar serviço' : 'Cadastrar serviço'}</h2><p>A duração define quanto tempo o horário fica reservado na agenda.</p></div>

                <label className="dashboard-management__field" htmlFor="service-name">Nome do serviço
                <input
                    id="service-name"
                    name="name"
                    type="text"
                    maxLength={120}
                    value={form.name}
                    onChange={handleChange}
                    placeholder="Ex.: Corte degradê"
                    required
                />
                </label>

                <label className="dashboard-management__field" htmlFor="service-description">Descrição (opcional)
                <textarea
                    id="service-description"
                    name="description"
                    maxLength={500}
                    value={form.description}
                    onChange={handleChange}
                    placeholder="Ex.: Máquina e tesoura, com acabamento na navalha"
                />
                </label>

                <label className="dashboard-management__field" htmlFor="service-price">Preço (R$)
                <input
                    id="service-price"
                    name="price"
                    type="text"
                    value={form.price}
                    onChange={handleChange}
                    inputMode="decimal"
                    placeholder="35,00"
                    required
                />
                </label>

                <label className="dashboard-management__field" htmlFor="service-duration">Duração (minutos)
                <input
                    id="service-duration"
                    name="duration"
                    type="number"
                    min="1"
                    max={MAX_SERVICE_DURATION_MINUTES}
                    step="1"
                    value={form.duration}
                    onChange={handleChange}
                    inputMode="numeric"
                    placeholder="30"
                    required
                />
                </label>

                <div className="dashboard-management__actions"><button className="dashboard-management__primary" type="submit" disabled={saving}>
                    {saving ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Cadastrar serviço'}
                </button>
                {editingId && (
                    <button className="dashboard-management__secondary" type="button" onClick={resetForm} disabled={saving}>
                        Cancelar edição
                    </button>
                )}</div>
                {formError && <p role="alert">{formError}</p>}
            </form>

            <section className="dashboard-management__panel services-management__list">
            <div className="dashboard-management__panel-heading"><h2>Seus serviços</h2><p>{services.length > 0 ? `${services.length} ${services.length === 1 ? 'serviço disponível' : 'serviços disponíveis'} para agendamento online.` : 'Os serviços cadastrados aparecem aqui.'}</p></div>
            {message && <p className="dashboard-management__notice" role="status">{message}</p>}

                {loading ? (
                    <p className="dashboard-management__empty">Carregando serviços...</p>
                ) : loadError ? (
                    <div className="dashboard-management__empty">
                        <p role="alert">{loadError}</p>
                        <button className="dashboard-management__secondary" type="button" onClick={loadServices}>Tentar novamente</button>
                    </div>
                ) : services.length === 0 ? (
                    <EmptyState icon="scissors" title="Nenhum serviço cadastrado ainda">
                        Cadastre seu primeiro serviço no formulário. Sem serviços, seus clientes não conseguem agendar.
                    </EmptyState>
                ) : (
                    <ul className="services-management__items">
                        {services.map((service) => (
                            <li className="services-management__item" key={service.id}>
                                <div className="services-management__item-heading"><h3>{service.name}</h3><span className="services-management__price">{formatMoney(service.price)}</span></div>
                                <p>{service.description || 'Sem descrição.'}</p>
                                <div className="services-management__item-footer"><span className="services-management__duration"><Icon name="clock" />{service.duration} min</span><div className="dashboard-management__actions"><button className="dashboard-management__secondary" type="button" onClick={() => startEditing(service)}><Icon name="edit" />Editar</button>
                                <button className="dashboard-management__danger" type="button" onClick={() => handleDelete(service)}><Icon name="trash" />Excluir</button></div></div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
            </div>
        </main>
    )
}
