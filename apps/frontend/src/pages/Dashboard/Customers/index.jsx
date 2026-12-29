import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { createCustomer, deleteCustomer, getCustomerDetails, listCustomers, setCustomerOptOut, updateCustomer } from '../../../services/customersApi.js'
import { formatDateTime, getErrorMessage } from '../../../utils/dashboard.js'
import { useLatestRequest } from '../../../hooks/useLatestRequest.js'
import Icon from '../../../components/ui/Icon.jsx'
import EmptyState from '../../../components/ui/EmptyState.jsx'
import LoadMore from '../../../components/ui/LoadMore.jsx'
import { useConfirm, useToast } from '../../../components/ui/feedbackContext.js'
import ReturnInfoBlock from './ReturnInfoBlock.jsx'
import ReminderDialog from './ReminderDialog.jsx'
import ReturnSettingsDialog from './ReturnSettingsDialog.jsx'
import { returnBadge } from './returnReminder.js'
import '../management.css'
import './customers.css'

const emptyForm = { name: '', phone: '' }

function getStatus(status) {
    if (status === 'confirmed') return { label: 'Confirmado', className: 'customers__status--confirmed' }
    if (status === 'cancelled') return { label: 'Cancelado', className: 'customers__status--cancelled' }
    if (status === 'no_show') return { label: 'Faltou', className: 'customers__status--no-show' }
    return { label: status || 'Outro', className: 'customers__status--other' }
}

function getInitials(name) {
    return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?'
}

function CustomerListEmpty({ filter, search, onCreate }) {
    if (filter === 'due' && !search) {
        return (
            <EmptyState icon="check" title="Ninguém para chamar agora">
                Quando um cliente passar do prazo de retorno sem voltar, ele aparece aqui.
            </EmptyState>
        )
    }
    return (
        <div className="customers__empty">
            <span className="customers__empty-icon" aria-hidden="true">+</span>
            <h3>{search ? 'Nenhum resultado' : 'Sua lista começa aqui'}</h3>
            <p>{search ? 'Tente buscar por outro nome ou telefone.' : 'Cadastre clientes ou aguarde novos agendamentos para formar sua carteira.'}</p>
            {!search && <button className="dashboard-management__secondary" type="button" onClick={onCreate}>Cadastrar primeiro cliente</button>}
        </div>
    )
}

export default function Customers() {
    const [customers, setCustomers] = useState([])
    const [dueCount, setDueCount] = useState(0)
    const [total, setTotal] = useState(0)
    const [loadingMore, setLoadingMore] = useState(false)
    const [loadMoreError, setLoadMoreError] = useState('')
    // Bumped on every list (re)load, so a "Carregar mais" page from an older list is dropped.
    const listGeneration = useRef(0)
    const [searchParams] = useSearchParams()
    // `?filtro=chamar` (link from the home page) opens the "Para chamar" queue.
    const [filter, setFilter] = useState(() => (searchParams.get('filtro') === 'chamar' ? 'due' : 'all'))
    const [search, setSearch] = useState('')
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [selectedId, setSelectedId] = useState('')
    const [details, setDetails] = useState(null)
    const [detailsLoading, setDetailsLoading] = useState(false)
    const [detailsError, setDetailsError] = useState('')
    const [detailsVersion, setDetailsVersion] = useState(0)
    const [formOpen, setFormOpen] = useState(false)
    const [editingId, setEditingId] = useState('')
    const [form, setForm] = useState(emptyForm)
    const [formError, setFormError] = useState('')
    const [message, setMessage] = useState('')
    const [saving, setSaving] = useState(false)
    const [reminderTarget, setReminderTarget] = useState(null)
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [optOutBusy, setOptOutBusy] = useState(false)
    const beginCustomersRequest = useLatestRequest()
    const confirm = useConfirm()
    const notify = useToast()

    const loadCustomers = useCallback(async (term = search, activeFilter = filter) => {
        const isCurrent = beginCustomersRequest()
        listGeneration.current += 1
        setLoading(true)
        setLoadError('')
        setLoadMoreError('')
        try {
            const result = await listCustomers(term.trim(), { returnStatus: activeFilter === 'due' ? 'due' : undefined })
            if (!isCurrent()) return
            setCustomers(result.customers)
            setDueCount(result.dueCount)
            setTotal(result.total ?? result.customers.length)
        } catch (error) {
            if (isCurrent()) setLoadError(getErrorMessage(error, 'Não foi possível carregar os clientes.'))
        } finally {
            if (isCurrent()) setLoading(false)
        }
    }, [search, filter, beginCustomersRequest])

    async function loadMoreCustomers() {
        const startedFor = listGeneration.current
        setLoadingMore(true)
        setLoadMoreError('')
        try {
            const page = await listCustomers(search.trim(), {
                returnStatus: filter === 'due' ? 'due' : undefined,
                offset: customers.length
            })
            // The search, filter or list changed meanwhile: this page is stale.
            if (listGeneration.current !== startedFor) return
            setCustomers((current) => {
                const known = new Set(current.map((customer) => customer.id))
                return [...current, ...page.customers.filter((customer) => !known.has(customer.id))]
            })
            setDueCount(page.dueCount)
            setTotal(page.total ?? total)
        } catch (error) {
            if (listGeneration.current !== startedFor) return
            setLoadMoreError(getErrorMessage(error, 'Não foi possível carregar mais clientes.'))
        } finally {
            setLoadingMore(false)
        }
    }

    useEffect(() => {
        const timeout = window.setTimeout(() => loadCustomers(search, filter), 220)
        return () => window.clearTimeout(timeout)
    }, [search, filter, loadCustomers])

    useEffect(() => {
        if (!selectedId) return undefined

        let active = true
        getCustomerDetails(selectedId)
            .then((result) => {
                if (!active) return
                setDetails(result)
                setDetailsError('')
            })
            .catch((error) => {
                if (active) setDetailsError(getErrorMessage(error, 'Não foi possível carregar o histórico.'))
            })
            .finally(() => { if (active) setDetailsLoading(false) })

        return () => { active = false }
    }, [selectedId, detailsVersion])

    const selectedCustomer = useMemo(
        () => customers.find((customer) => customer.id === selectedId)
            ?? (details?.customer?.id === selectedId ? details.customer : null),
        [customers, selectedId, details]
    )
    const selectedDetails = details?.customer?.id === selectedId ? details : null

    function selectCustomer(id) {
        if (id === selectedId) return
        setDetailsLoading(true)
        setDetailsError('')
        setSelectedId(id)
    }

    function retryDetails() {
        setDetailsLoading(true)
        setDetailsError('')
        setDetailsVersion((current) => current + 1)
    }

    function refreshAfterChange() {
        setDetailsVersion((current) => current + 1)
        loadCustomers(search, filter)
    }

    function changeFilter(nextFilter) {
        if (nextFilter === filter) return
        setLoading(true)
        setFilter(nextFilter)
    }

    function openCreateForm() {
        setEditingId('')
        setForm(emptyForm)
        setFormError('')
        setMessage('')
        setFormOpen(true)
    }

    function openEditForm(customer) {
        setEditingId(customer.id)
        setForm({ name: customer.name, phone: customer.phone })
        setFormError('')
        setMessage('')
        setFormOpen(true)
    }

    function closeForm() {
        if (saving) return
        setFormOpen(false)
        setEditingId('')
        setForm(emptyForm)
        setFormError('')
    }

    function handleChange(event) {
        const { name, value } = event.target
        setForm((current) => ({ ...current, [name]: value }))
        setFormError('')
    }

    async function handleSubmit(event) {
        event.preventDefault()
        if (saving) return

        const payload = { name: form.name.trim(), phone: form.phone.trim() }
        if (!payload.name || !payload.phone) {
            setFormError('Preencha o nome e o telefone do cliente.')
            return
        }

        setSaving(true)
        setFormError('')
        setMessage('')
        try {
            const saved = editingId
                ? await updateCustomer(editingId, payload)
                : await createCustomer(payload)
            setFormOpen(false)
            setEditingId('')
            setForm(emptyForm)
            setMessage(editingId ? 'Cliente atualizado.' : 'Cliente cadastrado.')
            await loadCustomers(search, filter)
            if (saved.id === selectedId) setDetailsVersion((current) => current + 1)
            else selectCustomer(saved.id)
        } catch (error) {
            setFormError(getErrorMessage(error, 'Não foi possível salvar o cliente.'))
        } finally {
            setSaving(false)
        }
    }

    async function resendReminder(customer) {
        const accepted = await confirm({
            title: `Avisar ${customer.name} de novo?`,
            message: 'Este cliente já foi avisado há menos de 7 dias. Mandar outra mensagem tão cedo pode incomodar.',
            confirmLabel: 'Reenviar mesmo assim'
        })
        if (accepted) setReminderTarget({ id: customer.id, name: customer.name })
    }

    async function toggleOptOut(customer, remindersOptOut) {
        setOptOutBusy(true)
        try {
            await setCustomerOptOut(customer.id, remindersOptOut)
            notify(remindersOptOut ? 'Este cliente não receberá mais avisos.' : 'Avisos reativados para este cliente.')
            refreshAfterChange()
        } catch (error) {
            notify(getErrorMessage(error, 'Não foi possível salvar a preferência.'), { tone: 'error' })
        } finally {
            setOptOutBusy(false)
        }
    }

    // LGPD, art. 18, VI: the customer asked to be erased. Past appointments
    // stay in the agenda and finance, without name and phone.
    async function eraseCustomer(customer) {
        const accepted = await confirm({
            title: `Excluir ${customer.name}?`,
            message: 'Nome, telefone, avisos e preferências deste cliente são apagados. Os atendimentos e pagamentos continuam no histórico, como “Cliente removido”. Não dá para desfazer.',
            confirmLabel: 'Excluir cliente',
            tone: 'danger'
        })
        if (!accepted) return
        try {
            await deleteCustomer(customer.id)
            setSelectedId('')
            setDetails(null)
            notify('Cliente excluído.')
            loadCustomers(search, filter)
        } catch (error) {
            notify(getErrorMessage(error, 'Não foi possível excluir o cliente.'), { tone: 'error' })
        }
    }

    function handleReminderRecorded() {
        setReminderTarget(null)
        notify('Aviso registrado. O cliente sai da fila por 7 dias.')
        refreshAfterChange()
    }

    return (
        <main className="dashboard-management customers-page">
            <header className="dashboard-management__header customers-page__header">
                <div>
                    <p className="dashboard-eyebrow">Atendimento</p>
                    <h1>Clientes</h1>
                    <p>Seus clientes com telefone e histórico de atendimentos. Quem agenda pela sua página entra aqui automaticamente.</p>
                </div>
                <div className="customers-page__actions">
                    <button className="dashboard-management__secondary" type="button" onClick={() => setSettingsOpen(true)}>
                        <Icon name="settings" />Aviso de retorno
                    </button>
                    <button className="dashboard-management__primary" type="button" onClick={openCreateForm}>
                        <Icon name="plus" />Novo cliente
                    </button>
                </div>
            </header>

            {message && <p className="dashboard-management__notice" role="status">{message}</p>}

            {formOpen && (
                <form className="dashboard-management__panel customers__form" onSubmit={handleSubmit}>
                    <div className="dashboard-management__panel-heading">
                        <h2>{editingId ? 'Editar cliente' : 'Cadastrar cliente'}</h2>
                        <p>Os dados podem ser atualizados manualmente a qualquer momento.</p>
                    </div>
                    <label className="dashboard-management__field" htmlFor="customer-name">Nome
                        <input id="customer-name" name="name" type="text" autoComplete="name" maxLength={100} required value={form.name} onChange={handleChange} />
                    </label>
                    <label className="dashboard-management__field" htmlFor="customer-phone">Telefone
                        <input id="customer-phone" name="phone" type="tel" autoComplete="tel" maxLength={25} required value={form.phone} onChange={handleChange} placeholder="(84) 99999-9999" />
                    </label>
                    {formError && <p role="alert">{formError}</p>}
                    <div className="dashboard-management__actions">
                        <button className="dashboard-management__primary" type="submit" disabled={saving}>
                            {saving ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Cadastrar cliente'}
                        </button>
                        <button className="dashboard-management__secondary" type="button" onClick={closeForm} disabled={saving}>Cancelar</button>
                    </div>
                </form>
            )}

            <div className="customers__grid">
                <section className="dashboard-management__panel customers__list-panel" aria-labelledby="customers-list-title">
                    <div className="dashboard-management__panel-heading">
                        <h2 id="customers-list-title">Sua carteira</h2>
                        <p>{total} {total === 1 ? 'cliente' : 'clientes'}{filter === 'due' ? ' para chamar de volta' : ''}</p>
                    </div>
                    <div className="customers__filter" role="group" aria-label="Filtrar clientes">
                        <button type="button" aria-pressed={filter === 'all'} className={`customers__filter-option${filter === 'all' ? ' customers__filter-option--active' : ''}`} onClick={() => changeFilter('all')}>
                            Todos
                        </button>
                        <button type="button" aria-pressed={filter === 'due'} className={`customers__filter-option${filter === 'due' ? ' customers__filter-option--active' : ''}`} onClick={() => changeFilter('due')}>
                            Para chamar ({dueCount})
                        </button>
                    </div>
                    <label className="customers__search" htmlFor="customer-search">
                        <span>Buscar cliente</span>
                        <input id="customer-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome ou telefone" />
                    </label>

                    {loading ? (
                        <p className="dashboard-management__empty" role="status">Carregando clientes...</p>
                    ) : loadError ? (
                        <div className="dashboard-management__empty">
                            <p role="alert">{loadError}</p>
                            <button className="dashboard-management__secondary" type="button" onClick={() => loadCustomers(search, filter)}>Tentar novamente</button>
                        </div>
                    ) : customers.length === 0 ? (
                        <CustomerListEmpty filter={filter} search={search} onCreate={openCreateForm} />
                    ) : (
                        <ul className="customers__items">
                            {customers.map((customer) => {
                                const badge = returnBadge(customer)
                                return (
                                    <li key={customer.id}>
                                        <button
                                            type="button"
                                            className={`customers__item${selectedId === customer.id ? ' customers__item--selected' : ''}`}
                                            onClick={() => selectCustomer(customer.id)}
                                            aria-current={selectedId === customer.id ? 'true' : undefined}
                                        >
                                            <span className="customers__avatar" aria-hidden="true">{getInitials(customer.name)}</span>
                                            <span className="customers__item-copy"><strong>{customer.name}</strong><span>{customer.phone}</span></span>
                                            {badge && <span className={`ui-badge ui-badge--${badge.tone}`}>{badge.label}</span>}
                                            <span className="customers__chevron" aria-hidden="true">›</span>
                                        </button>
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                    {!loading && !loadError && (
                        <LoadMore
                            shown={customers.length}
                            total={total}
                            loading={loadingMore}
                            error={loadMoreError}
                            label="Carregar mais clientes"
                            onLoadMore={loadMoreCustomers}
                        />
                    )}
                </section>

                <section className="dashboard-management__panel customers__details" aria-labelledby="customer-details-title">
                    {!selectedCustomer ? (
                        <div className="customers__detail-placeholder">
                            <span className="customers__placeholder-icon" aria-hidden="true">⌕</span>
                            <h2 id="customer-details-title">Detalhes do cliente</h2>
                            <p>Selecione alguém da lista para consultar os dados e o histórico de atendimentos.</p>
                        </div>
                    ) : (
                        <>
                            <div className="customers__profile">
                                <span className="customers__avatar customers__avatar--large" aria-hidden="true">{getInitials(selectedCustomer.name)}</span>
                                <div className="customers__profile-copy">
                                    <p className="dashboard-eyebrow">Cliente</p>
                                    <h2 id="customer-details-title">{selectedCustomer.name}</h2>
                                    <p>{selectedCustomer.phone}</p>
                                </div>
                                <div className="customers__profile-actions">
                                    <button className="dashboard-management__secondary" type="button" onClick={() => openEditForm(selectedCustomer)}>Editar</button>
                                    <button className="dashboard-management__secondary customers__erase" type="button" onClick={() => eraseCustomer(selectedCustomer)}>Excluir</button>
                                </div>
                            </div>
                            {selectedDetails && (
                                <ReturnInfoBlock
                                    info={selectedDetails.returnInfo}
                                    optOutBusy={optOutBusy}
                                    onCall={() => setReminderTarget({ id: selectedCustomer.id, name: selectedCustomer.name })}
                                    onResend={() => resendReminder(selectedCustomer)}
                                    onToggleOptOut={(value) => toggleOptOut(selectedCustomer, value)}
                                />
                            )}
                            <div className="customers__history-heading">
                                <div><h3>Histórico de atendimentos</h3><p>Agendamentos associados a este cliente.</p></div>
                            </div>
                            {detailsLoading ? (
                                <p className="dashboard-management__empty" role="status">Carregando histórico...</p>
                            ) : detailsError ? (
                                <div className="dashboard-management__empty">
                                    <p role="alert">{detailsError}</p>
                                    <button className="dashboard-management__secondary" type="button" onClick={retryDetails}>Tentar novamente</button>
                                </div>
                            ) : !selectedDetails?.appointments?.length ? (
                                <p className="dashboard-management__empty">Ainda não há atendimentos associados a este cliente.</p>
                            ) : (
                                <ul className="customers__history">
                                    {selectedDetails.appointments.map((appointment) => {
                                        const status = getStatus(appointment.status)
                                        return (
                                            <li className="customers__history-item" key={appointment.id}>
                                                <span className="customers__history-marker" aria-hidden="true" />
                                                <div className="customers__history-main">
                                                    <strong>{appointment.service?.name || 'Atendimento'}</strong>
                                                    <span>{formatDateTime(appointment.starts_at)}</span>
                                                    <small>Contato no agendamento: {appointment.customer_name} · {appointment.customer_phone}</small>
                                                </div>
                                                <span className={`customers__status ${status.className}`}>{status.label}</span>
                                            </li>
                                        )
                                    })}
                                </ul>
                            )}
                        </>
                    )}
                </section>
            </div>

            {reminderTarget && (
                <ReminderDialog
                    customerId={reminderTarget.id}
                    customerName={reminderTarget.name}
                    onClose={() => setReminderTarget(null)}
                    onRecorded={handleReminderRecorded}
                />
            )}

            {settingsOpen && (
                <ReturnSettingsDialog
                    onClose={() => setSettingsOpen(false)}
                    onSaved={() => {
                        setSettingsOpen(false)
                        notify('Aviso de retorno atualizado.')
                        refreshAfterChange()
                    }}
                />
            )}
        </main>
    )
}
