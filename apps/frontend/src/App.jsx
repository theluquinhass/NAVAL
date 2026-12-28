import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import NotFound from './pages/NotFound'
import ProtectedRoute from './routes/ProtectedRoute'
import GuestRoute from './routes/GuestRoute'
import ProfileRoute from './routes/ProfileRoute'
import SetupRoute from './routes/SetupRoute'
import ProductsRoute from './routes/ProductsRoute'
import SubscriptionRoute from './routes/SubscriptionRoute.jsx'
import AdminRoute from './routes/AdminRoute.jsx'
import UpdateBanner from './components/ui/UpdateBanner.jsx'
import { FORGOT_PASSWORD_PATH, RESET_PASSWORD_PATH } from './routes/authPaths.js'
import {
    Booking, Dashboard, DashboardLayout, ForgotPassword, LandingPage, LegalPage, Login, Register, ResetPassword, Setup, Subscribe,
    preloadPages
} from './routes/lazyPages.js'

preloadPages(window.location.pathname)

const AdminBarbershops = lazy(() => import('./pages/Admin/Barbershops'))
const AdminBarbershopDetail = lazy(() => import('./pages/Admin/Barbershops/Detail.jsx'))
const AdminReferrals = lazy(() => import('./pages/Admin/Referrals'))
const AdminReferralDetail = lazy(() => import('./pages/Admin/Referrals/Detail.jsx'))

const Services = lazy(() => import('./pages/Dashboard/Services'))
const WorkingHours = lazy(() => import('./pages/Dashboard/WorkingHours'))
const ScheduleBlocks = lazy(() => import('./pages/Dashboard/ScheduleBlocks'))
const Agenda = lazy(() => import('./pages/Dashboard/Agenda'))
const Customers = lazy(() => import('./pages/Dashboard/Customers'))
const Finance = lazy(() => import('./pages/Dashboard/Finance'))
const Personalization = lazy(() => import('./pages/Dashboard/Personalization'))
const Products = lazy(() => import('./pages/Dashboard/Products'))
const ProductsMovements = lazy(() => import('./pages/Dashboard/Products/Movements'))
const ProductsFinance = lazy(() => import('./pages/Dashboard/Products/Finance'))
const Settings = lazy(() => import('./pages/Dashboard/Settings'))

function AdminPage({ children }) {
    return (
        <AdminRoute>
            <Suspense fallback={<p className="dashboard-loading" role="status">Carregando página...</p>}>
                {children}
            </Suspense>
        </AdminRoute>
    )
}

function App() {
    return (
        <>
        <Suspense fallback={<p className="dashboard-loading" role="status">Carregando...</p>}>
        <Routes>
            <Route path='/' element={<GuestRoute><LandingPage /></GuestRoute>} />
            <Route path='/register' element={<GuestRoute> <Register /> </GuestRoute>} />
            <Route path='/login' element={<GuestRoute> <Login /> </GuestRoute>} />
            <Route path='/book/:slug' element={<Booking />} />
            {/* Public legal documents (also reachable while signed in). */}
            <Route path='/termos' element={<LegalPage documentId='terms' />} />
            <Route path='/termos/tratamento-de-dados' element={<LegalPage documentId='data-processing' />} />
            <Route path='/privacidade' element={<LegalPage documentId='privacy' />} />
            <Route path='/privacidade/agendamento' element={<LegalPage documentId='booking-notice' />} />
            {/* Frozen copies of past versions (Decreto 7.962/2013, art. 4º, IV). */}
            <Route path='/termos/versoes/:version' element={<LegalPage documentId='terms' />} />
            <Route path='/termos/tratamento-de-dados/versoes/:version' element={<LegalPage documentId='data-processing' />} />
            <Route path='/privacidade/versoes/:version' element={<LegalPage documentId='privacy' />} />
            <Route path='/privacidade/agendamento/versoes/:version' element={<LegalPage documentId='booking-notice' />} />
            <Route path='/setup' element={<ProtectedRoute><SetupRoute><Setup /></SetupRoute></ProtectedRoute>} />
            <Route path='/assinatura' element={<ProtectedRoute><ProfileRoute><Subscribe /></ProfileRoute></ProtectedRoute>} />
            <Route path='/dashboard' element={<ProtectedRoute><ProfileRoute><SubscriptionRoute><DashboardLayout /></SubscriptionRoute></ProfileRoute></ProtectedRoute>}>
                <Route index element={<Dashboard />} />
                <Route path='services' element={<Services />} />
                <Route path='working-hours' element={<WorkingHours />} />
                <Route path='schedule-blocks' element={<ScheduleBlocks />} />
                <Route path='agenda' element={<Agenda />} />
                <Route path='customers' element={<Customers />} />
                <Route path='finance' element={<Finance />} />
                <Route path='personalization' element={<Personalization />} />
                <Route path='products' element={<ProductsRoute><Products /></ProductsRoute>} />
                <Route path='products/movements' element={<ProductsRoute><ProductsMovements /></ProductsRoute>} />
                <Route path='products/finance' element={<ProductsRoute><ProductsFinance /></ProductsRoute>} />
                <Route path='business' element={<Settings />} />
                <Route path='settings' element={<Settings />} />
            </Route>
            <Route path='/admin/barbershops' element={<AdminPage><AdminBarbershops /></AdminPage>} />
            <Route path='/admin/barbershops/:id' element={<AdminPage><AdminBarbershopDetail /></AdminPage>} />
            <Route path='/admin/referrals' element={<AdminPage><AdminReferrals /></AdminPage>} />
            <Route path='/admin/referrals/:id' element={<AdminPage><AdminReferralDetail /></AdminPage>} />
            <Route path={FORGOT_PASSWORD_PATH} element={<GuestRoute><ForgotPassword /></GuestRoute>} />
            {/* Not a GuestRoute: the e-mail link arrives with a recovery session. */}
            <Route path={RESET_PASSWORD_PATH} element={<ResetPassword />} />
            <Route path='*' element={<NotFound />} />
        </Routes>
        </Suspense>
        <UpdateBanner />
        </>
    )
}
export default App
