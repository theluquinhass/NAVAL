import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../ui/Icon.jsx'
import { useAuth } from '../../hooks/useAuth.js'
import { deleteAccount, exportAccount } from '../../services/accountApi.js'
import { fortalezaToday, getErrorMessage } from '../../utils/dashboard.js'
import { APPOINTMENT_COLUMNS, CUSTOMER_COLUMNS, appointmentRows, downloadFile, toCsv } from '../../utils/dataExport.js'
import './dataRights.css'

const CONFIRMATION_WORD = 'EXCLUIR'
const DELETE_ERRORS = {
    503: 'Não foi possível cancelar a cobrança da assinatura agora. Nada foi excluído; tente de novo em alguns minutos.'
}

const DOWNLOADS = [
    { id: 'all', label: 'Tudo (JSON)', build: (data) => [JSON.stringify(data, null, 2), 'application/json', 'json'] },
    { id: 'clientes', label: 'Clientes (planilha)', build: (data) => [toCsv(data.customers ?? [], CUSTOMER_COLUMNS), 'text/csv;charset=utf-8', 'csv'] },
    { id: 'agendamentos', label: 'Agendamentos (planilha)', build: (data) => [toCsv(appointmentRows(data), APPOINTMENT_COLUMNS), 'text/csv;charset=utf-8', 'csv'] }
]

// Export and account deletion (LGPD, art. 18, V and VI). Shown in Settings and
// on the blocked-account screen: these rights do not depend on paying.
export default function DataRights() {
    const navigate = useNavigate()
    const { signOut } = useAuth()
    const [downloading, setDownloading] = useState('')
    const [exportError, setExportError] = useState('')
    const [confirmation, setConfirmation] = useState('')
    const [deleting, setDeleting] = useState(false)
    const [deleteError, setDeleteError] = useState('')

    async function handleDownload(download) {
        setDownloading(download.id)
        setExportError('')
        try {
            const data = await exportAccount()
            const [content, type, extension] = download.build(data)
            downloadFile(`naval-${download.id === 'all' ? 'dados' : download.id}-${fortalezaToday()}.${extension}`, content, type)
        } catch (error) {
            setExportError(getErrorMessage(error, 'Não foi possível baixar os seus dados.'))
        } finally {
            setDownloading('')
        }
    }

    async function handleDelete(event) {
        event.preventDefault()
        if (confirmation.trim().toUpperCase() !== CONFIRMATION_WORD) {
            setDeleteError(`Digite ${CONFIRMATION_WORD} para confirmar.`)
            return
        }
        setDeleting(true)
        setDeleteError('')
        try {
            await deleteAccount(confirmation.trim())
            await signOut().catch(() => {})
            navigate('/', { replace: true, state: { accountDeleted: true } })
        } catch (error) {
            setDeleteError(getErrorMessage(error, 'Não foi possível excluir a conta.', DELETE_ERRORS))
            setDeleting(false)
        }
    }

    return (
        <div className="data-rights">
            <section className="data-rights__block" aria-labelledby="data-rights-export-title">
                <h3 id="data-rights-export-title">Baixar meus dados</h3>
                <p>Uma cópia da sua barbearia: clientes, agendamentos, serviços, financeiro e estoque.</p>
                <div className="data-rights__downloads">
                    {DOWNLOADS.map((download) => (
                        <button
                            key={download.id}
                            type="button"
                            className="ui-button ui-button--secondary"
                            disabled={Boolean(downloading)}
                            onClick={() => handleDownload(download)}
                        >
                            <Icon name="download" />{downloading === download.id ? 'Preparando...' : download.label}
                        </button>
                    ))}
                </div>
                {exportError && <p className="ui-alert" role="alert"><Icon name="alert" />{exportError}</p>}
            </section>

            <section className="data-rights__block data-rights__block--danger" aria-labelledby="data-rights-delete-title">
                <h3 id="data-rights-delete-title">Excluir conta</h3>
                <p>
                    <strong>Não dá para desfazer.</strong> A assinatura é cancelada, sem novas cobranças, e todos os dados da
                    barbearia são apagados: clientes, agendamentos, financeiro, estoque e a página de agendamento.
                    Baixe seus dados antes, se quiser guardar.
                </p>
                <p className="data-rights__note">
                    Ficam guardados só os registros que a lei obriga: os de acesso por 6 meses e os de pagamento no Asaas.
                </p>
                <form className="data-rights__delete" onSubmit={handleDelete} noValidate>
                    <label htmlFor="data-rights-confirmation">Digite {CONFIRMATION_WORD} para confirmar</label>
                    <input
                        id="data-rights-confirmation"
                        type="text"
                        autoComplete="off"
                        value={confirmation}
                        onChange={(event) => { setConfirmation(event.target.value); setDeleteError('') }}
                        aria-describedby={deleteError ? 'data-rights-delete-error' : undefined}
                    />
                    {deleteError && <p className="ui-alert" id="data-rights-delete-error" role="alert"><Icon name="alert" />{deleteError}</p>}
                    <button type="submit" className="ui-button ui-button--danger" disabled={deleting}>
                        {deleting ? 'Excluindo...' : 'Excluir conta e dados'}
                    </button>
                </form>
            </section>
        </div>
    )
}
