import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { DirectionProvider } from './components/ui/direction'
import { applyTheme, readStoredTheme } from './store'
import './index.css'

applyTheme(readStoredTheme())

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <DirectionProvider direction="rtl">
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </DirectionProvider>
    </ErrorBoundary>
  </React.StrictMode>
)
