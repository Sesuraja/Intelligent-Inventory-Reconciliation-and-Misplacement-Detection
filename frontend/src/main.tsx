import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { SettingsProvider } from './context/SettingsContext.tsx'
import { ConfirmProvider } from './context/ConfirmContext.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <ConfirmProvider>
        <App />
      </ConfirmProvider>
    </SettingsProvider>
  </StrictMode>,
)
