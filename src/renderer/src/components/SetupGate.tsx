import { useEffect, useState, type ReactNode } from 'react'

import type { AppApi } from '@shared/api'
import { SetupWizard } from '@/features/setup/SetupWizard'

/**
 * FR-SETUP-01/07: a first launch lands in the wizard, full screen and without the sidebar, and
 * resumes there if the app was closed mid-way. Once `setupCompleted` is true the shell mounts.
 *
 * Plain-browser previews have no bridge; they get the shell rather than a wizard that cannot save.
 */
export function SetupGate({ children }: { children: ReactNode }) {
  // A plain-browser preview has no bridge, so it starts ready rather than showing a wizard that
  // could never save anything. The initial value is computed once, outside the effect.
  const [state, setState] = useState<'loading' | 'setup' | 'ready'>(() => {
    // The bridge type is non-optional, but a plain-browser preview really has no `window.api`.
    const bridge = (window as unknown as { api?: AppApi }).api
    return bridge?.settingsGet ? 'loading' : 'ready'
  })

  useEffect(() => {
    let active = true
    const api: AppApi | undefined = window.api
    if (!api?.settingsGet) return undefined
    api
      .settingsGet()
      .then((settings) => {
        if (active) setState(settings.setupCompleted ? 'ready' : 'setup')
      })
      .catch(() => {
        // A failed settings read must not lock the app behind a wizard.
        if (active) setState('ready')
      })
    return () => {
      active = false
    }
  }, [])

  if (state === 'loading') {
    return <div className="grid min-h-dvh place-items-center bg-bg text-sm text-text-muted">Loading…</div>
  }

  if (state === 'setup') {
    return <SetupWizard onComplete={() => setState('ready')} />
  }

  return <>{children}</>
}
