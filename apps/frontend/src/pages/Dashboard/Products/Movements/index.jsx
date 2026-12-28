import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { listMovements, listProducts, recordMovement } from '../../../../services/productsApi.js'
import { formatDateTime, formatMoney, getErrorMessage } from '../../../../utils/dashboard.js'
import { useIdempotencyKey } from '../../../../hooks/useIdempotencyKey.js'
import LoadMore from '../../../../components/ui/LoadMore.jsx'
import '../../management.css'
import '../products.css'
import { NOTE_PRIVACY_HINT } from '../../../../utils/notePrivacy.js'

const emptyMovement = { productId: '', movementType: 'entry', quantity: '', direction: '1', reason: '', note: '' }
// Changing one of these after a send makes a new movement (new key). Reason and note
// keep the key; the server compares them too and answers 409 if they differ.
const MOVEMENT_IDENTITY = ['productId', 'movementType', 'quantity', 'direction']
const MOVEMENT_LABELS = {
    entry: 'entrada',
    adjustment: 'ajuste',
    sale: 'venda',
    refund: 'devolução'
}

function validPositiveInteger(value) {
    return /^\d+$/.test(String(value)) && Number(value) >= 1
}

function MovementForm({ products, initialProductId, onCancel, onSaved }) {
    const [form, setForm] = useState({ ...emptyMovement, productId: initialProductId ?? products[0]?.id ?? '' })
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)
    // Retries resend the key, so a lost response does not add the stock twice.
    const idempotency = useIdempotencyKey(MOVEMENT_IDENTITY)

    const selectedProduct = products.find((product) => product.id === form.productId)
    const unitCost = Number(selectedProduct?.cost ?? 0)
    const canRegisterEntry = Number.isFinite(unitCost) && unitCost > 0
    const estimatedExpense = form.movementType === 'entry' && canRegisterEntry && validPositiveInteger(form.quantity)
        ? (unitCost * Number(form.quantity)).toFixed(2)
        : null

    function change(event) {
        const { name, value } = event.target
        setForm((current) => ({ ...current, [name]: value }))
        idempotency.fieldChanged(name)
        setError('')
    }

    async function submit(event) {
        event.preventDefault()
        if (!form.productId) {
            setError('Selecione o produto.')
            return
        }
        if (!validPositiveInteger(form.quantity)) {
            setError('Informe uma quantidade inteira maior que zero.')
            return
        }
        if (form.movementType === 'adjustment' && !form.reason.trim()) {
            setError('Ajustes de estoque exigem motivo.')
            return
        }
        if (form.movementType === 'entry' && !canRegisterEntry) {
            setError('Cadastre um custo maior que zero neste produto antes de registrar a entrada.')
            return
        }

        const payload = {
            productId: form.productId,
            movementType: form.movementType,
            quantity: Number(form.quantity),
            direction: form.movementType === 'adjustment' ? Number(form.direction) : null,
            reason: form.reason.trim() || null,
            note: form.note.trim() || null,
            idempotencyKey: idempotency.key
        }

        setSaving(true)
        setError('')
        try {
            idempotency.markSent()
            await recordMovement(payload)
            idempotency.saved()
            onSaved('Estoque atualizado.')
        } catch (submitError) {
            setError(getErrorMessage(submitError, 'Não foi possível registrar a movimentação.'))
        } finally {
            setSaving(false)
        }
    }

    return (
        <form className="dashboard-management__panel products-form" onSubmit={submit}>
            <div className="dashboard-management__panel-heading">
                <h2>Registrar movimentação</h2>
                <p>Entradas somam ao estoque e geram despesa de compra pelo custo do produto. Ajustes não geram despesa e sempre exigem motivo.</p>
            </div>
            <label className="dashboard-management__field" htmlFor="movement-product">Produto
                <select id="movement-product" name="productId" required value={form.productId} onChange={change}>
                    <option value="">Selecione um produto</option>
                    {products.map((product) => (
                        <option key={product.id} value={product.id}>{product.name} · {product.stock} em estoque</option>
                    ))}
                </select>
            </label>
            <label className="dashboard-management__field" htmlFor="movement-type">Tipo
                <select id="movement-type" name="movementType" value={form.movementType} onChange={change}>
                    <option value="entry">Entrada</option>
                    <option value="adjustment">Ajuste</option>
                </select>
            </label>
            <label className="dashboard-management__field" htmlFor="movement-quantity">Quantidade
                <input id="movement-quantity" name="quantity" type="number" min="1" required value={form.quantity} onChange={change} />
            </label>
            {form.movementType === 'adjustment' && (
                <label className="dashboard-management__field" htmlFor="movement-direction">Direção
                    <select id="movement-direction" name="direction" value={form.direction} onChange={change}>
                        <option value="1">Somar ao estoque</option>
                        <option value="-1">Subtrair do estoque</option>
                    </select>
                </label>
            )}
            <label className="dashboard-management__field products-form__wide" htmlFor="movement-reason">Motivo {form.movementType === 'adjustment' ? '(obrigatório)' : '(opcional)'}
                <input id="movement-reason" name="reason" type="text" maxLength={500} value={form.reason} onChange={change} />
            </label>
            <label className="dashboard-management__field products-form__wide" htmlFor="movement-note">Observação (opcional)
                <input id="movement-note" name="note" type="text" maxLength={500} aria-describedby="movement-note-hint" value={form.note} onChange={change} />
                <small id="movement-note-hint" className="dashboard-management__field-hint">{NOTE_PRIVACY_HINT}</small>
            </label>
            {form.movementType === 'entry' && (
                <p className="products-form__wide products-movement-hint">
                    {estimatedExpense ? (
                        <>Despesa gerada em Vendas e compras: <strong>{formatMoney(estimatedExpense)}</strong> ({form.quantity} x {formatMoney(unitCost)}).</>
                    ) : (
                        <>Defina o custo do produto para registrar a entrada como despesa.</>
                    )}
                </p>
            )}
            {error && <p className="products-form__wide" role="alert">{error}</p>}
            <div className="dashboard-management__actions products-form__wide">
                <button className="dashboard-management__primary" type="submit" disabled={saving}>
                    {saving ? 'Salvando...' : 'Registrar movimentação'}
                </button>
                <button className="dashboard-management__secondary" type="button" onClick={onCancel} disabled={saving}>Cancelar</button>
            </div>
        </form>
    )
}

export default function ProductsMovements() {
    const [searchParams] = useSearchParams()
    const initialProductId = searchParams.get('productId') ?? ''
    const [products, setProducts] = useState([])
    const [movements, setMovements] = useState([])
    const [productFilter, setProductFilter] = useState(initialProductId)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [message, setMessage] = useState('')
    const [form, setForm] = useState('')
    const [movementProductId, setMovementProductId] = useState('')
    // The first page comes with the total; "Carregar mais" appends the next ones.
    const [total, setTotal] = useState(0)
    const [loadingMore, setLoadingMore] = useState(false)
    const [loadMoreError, setLoadMoreError] = useState('')
    // A background reload (after saving) keeps the list on screen; "Carregar mais" waits for it.
    const [reloading, setReloading] = useState(false)
    const generation = useRef(0)

    const loadData = useCallback(async (isActive = () => true) => {
        generation.current += 1
        const current = generation.current
        setReloading(true)
        try {
            const [nextProducts, firstPage] = await Promise.all([
                listProducts(),
                listMovements(productFilter || null)
            ])
            if (!isActive()) return
            setProducts(nextProducts)
            setMovements(firstPage.movements)
            setTotal(firstPage.total)
            setLoadMoreError('')
            setError('')
        } catch (loadError) {
            if (!isActive()) return
            setProducts([])
            setMovements([])
            setTotal(0)
            setError(getErrorMessage(loadError, 'Não foi possível carregar as movimentações.'))
        } finally {
            if (isActive()) setLoading(false)
            if (generation.current === current) setReloading(false)
        }
    }, [productFilter])

    useEffect(() => {
        let active = true
        // State updates happen after the request resolves, not during the effect body.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        loadData(() => active)
        return () => { active = false }
    }, [loadData])

    const productNames = useMemo(
        () => Object.fromEntries(products.map((product) => [product.id, product.name])),
        [products]
    )

    async function loadMore() {
        const startedFor = generation.current
        setLoadingMore(true)
        setLoadMoreError('')
        try {
            const page = await listMovements(productFilter || null, { offset: movements.length })
            // The filter changed or the list reloaded meanwhile: this page is stale.
            if (generation.current !== startedFor) return
            setMovements((current) => {
                const known = new Set(current.map((movement) => movement.id))
                return [...current, ...page.movements.filter((movement) => !known.has(movement.id))]
            })
            setTotal(page.total)
        } catch (loadError) {
            if (generation.current !== startedFor) return
            setLoadMoreError(getErrorMessage(loadError, 'Não foi possível carregar mais movimentações.'))
        } finally {
            setLoadingMore(false)
        }
    }

    function saved(text) {
        setMessage(text)
        setForm('')
        setMovementProductId('')
        loadData()
    }

    function openForm() {
        setMovementProductId(productFilter)
        setForm('movement')
    }

    return (
        <main className="dashboard-management products-page">
            <header className="dashboard-management__header">
                <p className="dashboard-eyebrow">Produtos</p>
                <h1>Movimentações de produtos</h1>
                <p>Registre entradas e ajustes, e acompanhe o histórico de estoque, vendas e devoluções.</p>
            </header>

            {message && <p className="dashboard-management__notice" role="status">{message}</p>}
            {error && (
                <div className="products-error" role="alert">
                    <p>{error}</p>
                    <button className="dashboard-management__secondary" type="button" onClick={() => {
                        setLoading(true)
                        loadData()
                    }}>Tentar novamente</button>
                </div>
            )}

            <div className="products-actions">
                <button className="dashboard-management__primary" type="button" onClick={openForm} disabled={products.length === 0}>Nova movimentação</button>
            </div>

            {form === 'movement' && (
                <MovementForm
                    key={movementProductId || 'new'}
                    products={products}
                    initialProductId={movementProductId}
                    onCancel={() => { setForm(''); setMovementProductId('') }}
                    onSaved={saved}
                />
            )}

            {loading ? (
                <p className="dashboard-management__empty" role="status">Carregando movimentações...</p>
            ) : (
                <section className="dashboard-management__panel" aria-labelledby="movements-list-title">
                    <div className="dashboard-management__panel-heading">
                        <h2 id="movements-list-title">Histórico de estoque</h2>
                        <p>{Math.max(total, movements.length)} movimentação(ões) no filtro selecionado.</p>
                    </div>
                    <label className="dashboard-management__field products-filter" htmlFor="movement-filter">Filtrar por produto
                        <select id="movement-filter" value={productFilter} onChange={(event) => {
                                setError('')
                                if (event.target.value !== productFilter) setLoading(true)
                                setProductFilter(event.target.value)
                            }}>
                            <option value="">Todos os produtos</option>
                            {products.map((product) => (
                                <option key={product.id} value={product.id}>{product.name}</option>
                            ))}
                        </select>
                    </label>
                    {movements.length === 0 ? (
                        <p className="dashboard-management__empty">Nenhuma movimentação registrada.</p>
                    ) : (
                        <ul className="products-movements">
                            {movements.map((movement) => (
                                <li key={movement.id}>
                                    <div className="products-movements__copy">
                                        <strong>{productNames[movement.product_id] ?? 'Produto removido'} · {MOVEMENT_LABELS[movement.movement_type] ?? movement.movement_type}</strong>
                                        <span>{formatDateTime(movement.occurred_at ?? movement.created_at)}{movement.reason ? ` · ${movement.reason}` : ''}</span>
                                        {movement.note && <small>{movement.note}</small>}
                                    </div>
                                    <span className={movement.direction === 1 ? 'products-movements__amount' : 'products-movements__amount products-movements__amount--out'}>
                                        {movement.direction === 1 ? '+' : '−'}{movement.quantity}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                    <LoadMore
                        shown={movements.length}
                        total={total}
                        loading={loadingMore}
                        disabled={reloading}
                        error={loadMoreError}
                        label="Carregar mais movimentações"
                        onLoadMore={loadMore}
                    />
                </section>
            )}
        </main>
    )
}
