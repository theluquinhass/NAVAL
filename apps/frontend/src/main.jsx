import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext.jsx'
import { ThemeProvider } from './contexts/ThemeContext.jsx'
import FeedbackProvider from './components/ui/FeedbackProvider.jsx'
import ErrorBoundary from './components/errors/ErrorBoundary.jsx'
import { startInstallCapture } from './utils/installApp.js'
import { captureReferral } from './utils/referral.js'
import './styles/global.css'
import App from './App.jsx'

startInstallCapture()
captureReferral()


createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <ThemeProvider>
          <AuthProvider>
            <FeedbackProvider>
              <App />
            </FeedbackProvider>
          </AuthProvider>
        </ThemeProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
)

