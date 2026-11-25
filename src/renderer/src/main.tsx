import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HashRouter } from 'react-router-dom' // HashRouter is required (SRS 2.5) so loadURL works on file://
import App from './App'
import { ZoomShortcuts } from './components/ZoomShortcuts'
import { MotionRoot } from './lib/reduceMotion'
import { startRouteMemory } from './lib/routeMemory'
import './index.css'

// FR-NAV Back (owner, 2026-11-17): remember the last screen Back may return to, so a title opened
// from Library goes back to Library instead of falling through to Discover.
startRouteMemory()

/** Data comes over IPC from the engine; one retry is enough and focus refetches are noise. */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: false
    }
  }
})

const container = document.getElementById('root')
if (!container) throw new Error('#root is missing from index.html')

createRoot(container).render(
  <StrictMode>
    <HashRouter>
      <QueryClientProvider client={queryClient}>
        <MotionRoot />
        <ZoomShortcuts />
        <App />
      </QueryClientProvider>
    </HashRouter>
  </StrictMode>
)
