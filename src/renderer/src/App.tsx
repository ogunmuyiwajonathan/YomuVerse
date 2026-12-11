import { useEffect, useState } from 'react'
import { AppRoutes } from '@/app/AppRoutes'
import { CommandPalette } from '@/components/CommandPalette'
import { ArchiveDropTarget } from '@/features/local/ArchiveDropTarget'
import { EngineGate } from '@/components/EngineGate'
import { SetupGate } from '@/components/SetupGate'
import { TestProfileBadge } from '@/components/TestProfileBadge'
import { ToastHost } from '@/components/Toast'
import { applyTheme } from '@/lib/theme'
import { applyAccent } from '@/lib/accent'
import { useSettings } from '@/store/settings'
import type { AppApi } from '@shared/api'

export default function App() {
  const [version, setVersion] = useState('0.0.0')
  // FR-SET-10 / FR-SET-01: the palette is an attribute on <html> and the accent one variable;
  // index.css keys its overrides and derives every tint from them.
  const theme = useSettings((state) => state.theme)
  const accent = useSettings((state) => state.accent)
  useEffect(() => {
    applyTheme(theme)
    applyAccent(accent)
  }, [theme, accent])

  // FR-ABOUT-01 reads the version from Electron, not package.json.
  useEffect(() => {
    let cancelled = false
    // The bridge only exists inside Electron. Guarding here keeps the shell renderable in a
    // plain browser (dev preview, /dev routes) instead of blanking the whole tree.
    const api: AppApi | undefined = window.api
    if (!api) return
    api
      .getVersion()
      .then((v) => {
        if (!cancelled) setVersion(v)
      })
      .catch(() => {
        // A failed version read must never take the shell down with it.
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <>
      {/* Owner 2026-12-07: a launch inside a throwaway profile says so on every screen, the
          wizard included — the shell is not mounted during setup. */}
      <TestProfileBadge />
      {/* FR-SETUP-01/07: the wizard owns a first launch, before the shell and its engine gate. */}
      <SetupGate>
        {/* SYS-09: a failed engine replaces the shell with an error screen and a Retry action. */}
        <EngineGate>
          <AppRoutes version={version} />
          {/* FR-CMD-01/03: one palette for screens, actions and shelf titles, outside the routes so
              it is available on every screen. */}
          <ArchiveDropTarget />
          <CommandPalette />
        </EngineGate>
      </SetupGate>
      <ToastHost />
    </>
  )
}
