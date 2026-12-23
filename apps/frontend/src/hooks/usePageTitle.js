import { useEffect } from 'react'

export const DEFAULT_TITLE = 'NAVAL — Gestão e agendamento online para barbearias'

const DASHBOARD_TITLES = {
    '/dashboard': 'Início',
    '/dashboard/agenda': 'Agenda',
    '/dashboard/customers': 'Clientes',
    '/dashboard/services': 'Serviços',
    '/dashboard/working-hours': 'Horários',
    '/dashboard/schedule-blocks': 'Bloqueios de horário',
    '/dashboard/finance': 'Financeiro',
    '/dashboard/personalization': 'Personalização',
    '/dashboard/products': 'Estoque',
    '/dashboard/products/movements': 'Movimentações',
    '/dashboard/products/finance': 'Vendas e compras',
    '/dashboard/settings': 'Configurações',
    '/dashboard/business': 'Configurações'
}

/** Name of a dashboard section from its path (for the browser tab). */
export function dashboardPageTitle(pathname) {
    return DASHBOARD_TITLES[pathname.replace(/\/+$/, '') || '/'] ?? 'Painel'
}

/** Sets the browser tab title ("Agenda · NAVAL") and restores the previous one on unmount. */
export function usePageTitle(title) {
    useEffect(() => {
        const previous = document.title
        document.title = title ? `${title} · NAVAL` : DEFAULT_TITLE
        return () => { document.title = previous }
    }, [title])
}
