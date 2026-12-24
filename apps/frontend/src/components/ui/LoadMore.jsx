/**
 * "Mostrando X de Y" + a button for the next page of a long list. Renders
 * nothing once every row is on screen. `disabled` holds the button while the
 * list itself reloads, so a page counted on the old rows is never appended.
 */
export default function LoadMore({ shown, total, loading, disabled = false, error, label, onLoadMore }) {
    if (!(total > shown)) return null
    return (
        <div className="ui-load-more">
            <p>Mostrando {shown} de {total}.</p>
            {error && <p role="alert">{error}</p>}
            <button className="ui-button ui-button--secondary" type="button" disabled={loading || disabled} onClick={onLoadMore}>
                {loading ? 'Carregando...' : label}
            </button>
        </div>
    )
}
