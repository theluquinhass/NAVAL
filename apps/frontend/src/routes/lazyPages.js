import { lazy } from 'react'

// One chunk per page: a customer opening a booking link does not download the
// landing page, the dashboard or the legal documents. A chunk that vanished
// after a deploy is handled by ErrorBoundary (utils/chunkReload.js).
const LOADERS = {
    landing: () => import('../pages/LandingPage'),
    register: () => import('../pages/Register'),
    login: () => import('../pages/Login'),
    booking: () => import('../pages/Booking'),
    legal: () => import('../pages/Legal'),
    setup: () => import('../pages/Setup'),
    subscribe: () => import('../pages/Subscribe'),
    forgotPassword: () => import('../pages/PasswordRecovery/ForgotPassword.jsx'),
    resetPassword: () => import('../pages/PasswordRecovery/ResetPassword.jsx'),
    dashboardLayout: () => import('../components/layout/DashboardLayout.jsx'),
    dashboardHome: () => import('../pages/Dashboard')
}

export const LandingPage = lazy(LOADERS.landing)
export const Register = lazy(LOADERS.register)
export const Login = lazy(LOADERS.login)
export const Booking = lazy(LOADERS.booking)
export const LegalPage = lazy(LOADERS.legal)
export const Setup = lazy(LOADERS.setup)
export const Subscribe = lazy(LOADERS.subscribe)
export const ForgotPassword = lazy(LOADERS.forgotPassword)
export const ResetPassword = lazy(LOADERS.resetPassword)
export const DashboardLayout = lazy(LOADERS.dashboardLayout)
export const Dashboard = lazy(LOADERS.dashboardHome)

/** Chunks (keys of LOADERS) the first screen of this address needs. */
export function pagesForPath(pathname) {
    const path = pathname.replace(/\/+$/, '') || '/'
    if (path === '/') return ['landing']
    if (path === '/login') return ['login']
    if (path === '/register') return ['register']
    if (path.startsWith('/book/')) return ['booking']
    if (/^\/(termos|privacidade)(\/|$)/.test(path)) return ['legal']
    if (path === '/dashboard') return ['dashboardLayout', 'dashboardHome']
    if (path.startsWith('/dashboard/')) return ['dashboardLayout']
    return []
}

/**
 * Starts downloading the first page while the session is still being read,
 * instead of after it. Failures are ignored: the render asks again and reports.
 */
export function preloadPages(pathname, loaders = LOADERS) {
    for (const page of pagesForPath(pathname)) loaders[page]().catch(() => {})
}
