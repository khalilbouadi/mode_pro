import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// اختبار آلي فقط (لا يُبنى في الإصدار)
if (import.meta.env.VITE_TEST) {
  import('./lib/sync').then(m => { (window as unknown as Record<string, unknown>).__mp = m })
}
