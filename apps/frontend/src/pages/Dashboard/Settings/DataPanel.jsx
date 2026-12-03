import DataRights from '../../../components/account/DataRights.jsx'

export default function DataPanel({ activeTab }) {
    return (
        <section className="dashboard-management__panel settings__panel" role="tabpanel" id="settings-panel-data" aria-labelledby="settings-tab-data" hidden={activeTab !== 'data'}>
            <div className="dashboard-management__panel-heading">
                <h2>Seus dados</h2>
                <p>Baixe uma cópia de tudo o que a sua barbearia tem no NAVAL ou exclua a conta.</p>
            </div>
            {activeTab === 'data' && <DataRights />}
        </section>
    )
}
