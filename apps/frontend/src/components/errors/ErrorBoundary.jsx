import { Component } from 'react'
import { reloadOnceForChunkError } from '../../utils/chunkReload.js'
import './ErrorBoundary.css'

function ErrorFallback({ onReload = () => window.location.reload() }) {
    return (
        <main className="error-boundary">
            <section className="error-boundary__card" role="alert" aria-labelledby="error-boundary-title">
                <h1 id="error-boundary-title">Algo deu errado</h1>
                <p>Não foi possível exibir esta página. Recarregue para tentar de novo; seus dados salvos não foram afetados.</p>
                <button className="ui-button ui-button--primary" type="button" onClick={onReload}>Recarregar</button>
            </section>
        </main>
    )
}

// React has no hook for render errors, so this stays a class component.
export default class ErrorBoundary extends Component {
    constructor(props) {
        super(props)
        this.state = { error: null }
    }

    static getDerivedStateFromError(error) {
        return { error }
    }

    componentDidCatch(error, info) {
        // A stale chunk after a deploy is fixed by loading the new build.
        if (reloadOnceForChunkError(error, this.props.reloadOptions)) return
        console.error('Erro não tratado na interface', error, info?.componentStack)
    }

    render() {
        if (this.state.error) return <ErrorFallback onReload={this.props.onReload} />
        return this.props.children
    }
}
