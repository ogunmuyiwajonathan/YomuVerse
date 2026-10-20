import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom' // HashRouter is required (SRS 2.5) so loadURL works on file://
import App from './App'
import './index.css'

const container = document.getElementById('root')
if (!container) throw new Error('#root is missing from index.html')

// D-54: the shell must never page-zoom. The caption buttons are drawn by Windows outside the
// page, so a Ctrl+wheel that scaled the UI would slide them off the header. This only cancels
// the browser's zoom gesture — the reader still receives the wheel event for FR-RDR-04.
window.addEventListener(
  'wheel',
  (event) => {
    if (event.ctrlKey) event.preventDefault()
  },
  { passive: false, capture: true }
)

createRoot(container).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>
)
