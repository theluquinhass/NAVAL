import { useNewVersion } from '../../hooks/useNewVersion.js'
import './updateBanner.css'

function reloadPage() {
    window.location.reload()
}

// A new deploy is live while this tab still runs the old code: offer a reload
// (never automatic, so nothing being typed is lost).
export default function UpdateBanner({ reload = reloadPage }) {
    const available = useNewVersion()
    if (!available) return null

    return (
        <div className="update-banner" role="status">
            <span>Nova versão do NAVAL disponível. Atualize para usar as correções mais recentes.</span>
            <button className="update-banner__button" type="button" onClick={reload}>Atualizar</button>
        </div>
    )
}
