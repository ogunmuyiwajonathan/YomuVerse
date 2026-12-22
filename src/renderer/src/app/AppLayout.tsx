import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, useReducedMotion } from 'framer-motion'
import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from '@/components/Sidebar'
import { AppShortcutOverlay } from '@/components/AppShortcutOverlay'
import { StartupSplash } from '@/components/StartupSplash'
import { useEngineStatus } from '@/lib/useEngineStatus'
import {
  markSplashSeen,
  shouldShowSplash,
  splashSeenThisSession,
  SPLASH_MIN_MS
} from '@/lib/splash'
import { ScreenTransition } from './ScreenTransition'
import { useExtensionUpdates } from '@/lib/extensionUpdates'
import { useUpdatesCount } from '@/lib/updatesCount'
import { AppTourHost } from '@/features/tour/AppTourHost'
import { useTour } from '@/features/tour/tourstore'
import { UpdaterHost } from '@/features/updater/UpdaterHost'
import { useSettings } from '@/store/settings'
import { useShortcutOverlay } from '@/store/shortcutOverlay'
import { useDemoStore } from '@/store/demo'
import { matchesShortcut, resolveShortcuts } from '@/lib/shortcuts'
import { useViewportWidth } from '@/lib/useViewportWidth'
import { SURFACE_HEX } from '@shared/config'

const SHORTCUT_PATHS: Record<string, string> = {
  'nav.library': '/library',
  'nav.updates': '/updates',
  'nav.recent': '/recent',
  'nav.browse': '/browse',
  'nav.downloads': '/downloads',
  'nav.extensions': '/extensions',
  'nav.novels': '/novels',
  'nav.settings': '/settings'
}

/** Below this the 264px rail would squeeze the content area, so it collapses temporarily. */
const NARROW_WIDTH_PX = 1000

/** The shared shell every screen renders inside (FR-NAV-01). */
export function AppLayout({ version }: { version: string }) {
  const savedCollapsed = useSettings((s) => s.sidebarCollapsed) ?? false
  const autoCollapsed = useSettings((s) => s.autoCollapsed)
  const setAutoCollapsed = useSettings((s) => s.setAutoCollapsed)
  const setCollapsed = useSettings((s) => s.setSidebarCollapsed)
  const load = useSettings((s) => s.load)
  const loaded = useSettings((s) => s.loaded)
  const location = useLocation()

  // FR-NAV-05: extension updates are the first thing to use the red "needs you" badge. The
  // number comes from the same `['extensions']` cache the Extensions screen writes, so a
  // refresh or an install/update/uninstall moves both without a timer.
  const extensionUpdates = useExtensionUpdates()
  // FR-UPD-05: titles with unread chapters get a count on the Updates nav item, from the same
  // ['library'] cache the shelf uses — no second read of the engine.
  const updatesCount = useUpdatesCount()

  // D-42: the saved choice, OR a temporary narrow-window collapse. The narrow case never
  // writes settings, so widening the window restores whatever the user last chose.
  const collapsed = savedCollapsed || autoCollapsed

  // FR-NAV-03: state is persisted, so it survives a restart.
  useEffect(() => {
    void load()
  }, [load])

  // FR-NAV-03: Ctrl+B, plus the Ctrl+1..6 / Ctrl+, navigation hints — rebound ids applied
  // over the defaults (FR-SET-03); with no overrides this is exactly GLOBAL_SHORTCUTS.
  const shortcutOverrides = useSettings((s) => s.shortcuts)
  const shortcuts = useMemo(() => resolveShortcuts(shortcutOverrides), [shortcutOverrides])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      for (const s of shortcuts) {
        if (!matchesShortcut(e, s)) continue
        if (s.id === 'nav.toggleSidebar') {
          e.preventDefault()
          void setCollapsed(!collapsed)
          return
        }
        const path = SHORTCUT_PATHS[s.id]
        if (path) {
          e.preventDefault()
          window.location.hash = `#${path}`
          return
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [collapsed, setCollapsed, shortcuts])

  // D-42: a narrow window collapses the rail for the current session only. The width comes
  // from useViewportWidth, which re-measures on maximize/restore/zoom as well — a plain
  // 'resize' listener can be skipped by Electron on those paths, leaving the rail collapsed
  // after the window comes back full size (owner, 2026-12-14).
  const viewportWidth = useViewportWidth()
  useEffect(() => {
    setAutoCollapsed(viewportWidth < NARROW_WIDTH_PX)
  }, [viewportWidth, setAutoCollapsed])

  // FR-NAV-14: the opening splash is engine-status driven, never a "first launch" flag.
  const engineStatus = useEngineStatus()
  const status = engineStatus?.status ?? null
  const hasBridge = typeof window !== 'undefined' && window.api?.engineStatus !== undefined
  const [e2e, setE2E] = useState(false)
  const [knownE2E, setKnownE2E] = useState(() => !window.api?.appIsE2E)
  const [capture, setCapture] = useState(false)
  const [knownCapture, setKnownCapture] = useState(() => !window.api?.appCapture)
  const [splashPhase, setSplashPhase] = useState<'idle' | 'visible' | 'leaving' | 'hidden'>('idle')
  const [splashElapsedMs, setSplashElapsedMs] = useState(0)
  const [startedAt] = useState(() => Date.now())
  const firstStatus = useRef<typeof status>(null)

  useEffect(() => {
    const api = window.api
    if (!api?.appIsE2E) return
    let active = true
    void api
      .appIsE2E()
      .then((flag) => {
        if (active) setE2E(flag)
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setKnownE2E(true)
      })
    if (api.appCapture) {
      void api
        .appCapture()
        .then((flag) => {
          if (active) setCapture(flag)
        })
        .catch(() => undefined)
        .finally(() => {
          if (active) setKnownCapture(true)
        })
    }
    return () => {
      active = false
    }
  }, [])

  // Demo mode (FR-UI-09) starts outside React (tour host / capture tooling),
  // so mirror main's flag with a slow poll; updater and sidebar surfaces
  // quiet down while it is on (no update noise over demo captures).
  useEffect(() => {
    const refresh = (): void => {
      void useDemoStore.getState().refresh()
    }
    refresh()
    const id = window.setInterval(refresh, 1500)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (splashPhase !== 'idle' || status === null || !knownE2E || !knownCapture) return
    if (firstStatus.current === null) firstStatus.current = status
    if (
      shouldShowSplash({
        hasBridge,
        e2e,
        capture,
        readyOnFirstObservation: firstStatus.current === 'ready',
        seenThisSession: splashSeenThisSession(),
        status,
        elapsedMs: splashElapsedMs
      })
    ) {
      setSplashPhase('visible')
    } else {
      setSplashPhase('hidden')
    }
  }, [splashPhase, status, knownE2E, hasBridge, e2e, capture, knownCapture, splashElapsedMs])

  const motionSetting = useSettings((s) => s.reduceMotion)
  const osReducedMotion = useReducedMotion() === true
  const reducedMotion = motionSetting === 'system' ? osReducedMotion : motionSetting === 'on'

  useEffect(() => {
    if (splashPhase !== 'visible') return
    const timer = setInterval(
      () => setSplashElapsedMs(Date.now() - startedAt),
      100
    )
    return () => clearInterval(timer)
  }, [splashPhase, startedAt])

  useEffect(() => {
    if (splashPhase !== 'visible') return
    if (status === 'failed') {
      // EngineErrorScreen owns this; never leave a splash over the recovery screen.
      const timer = setTimeout(() => {
        markSplashSeen()
        setSplashPhase('hidden')
      }, 0)
      return () => clearTimeout(timer)
    }
    if (status !== 'ready') return
    const remaining = Math.max(0, SPLASH_MIN_MS - (Date.now() - startedAt))
    const timer = setTimeout(() => {
      setSplashElapsedMs(Date.now() - startedAt)
      setSplashPhase('leaving')
    }, remaining)
    return () => clearTimeout(timer)
  }, [splashPhase, status, startedAt])

  useEffect(() => {
    if (splashPhase !== 'leaving') return
    // Fade-out only (owner request): give the splash exit its 0.35 s, then reveal.
    const timer = setTimeout(() => {
      markSplashSeen()
      setSplashPhase('hidden')
    }, reducedMotion ? 140 : 380)
    return () => clearTimeout(timer)
  }, [splashPhase, reducedMotion])

  const showSplash = splashPhase === 'visible' || splashPhase === 'leaving'

  // FR-UI-07: `?` opens the app shortcut overlay outside the reader. The tour's closing card
  // opens it through the same shared store, so it never replays a synthetic key into the guard.
  const shortcutsOpen = useShortcutOverlay((state) => state.open)
  const setShortcutsOpen = useShortcutOverlay((state) => state.setOpen)
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]') !== null &&
          target !== null) return
      if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault()
        useShortcutOverlay.getState().toggle()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // FR-NAV-06: the reader owns the whole window — no sidebar while reading.
  const isReader = location.pathname.startsWith('/read')

  // FR-ABOUT-05n: what the update card must know about the rest of the app. The wizard is
  // excluded by construction — `SetupGate` mounts this layout only after setup is done.
  const tourActive = useTour((state) => state.activeTour !== null)

  if (!loaded) {
    // Same surface as the splash, so settings loading can never paint the dark-blue homepage.
    return (
      <div
        className="h-full w-full"
        style={{ background: SURFACE_HEX }}
        aria-busy="true"
        aria-label="Loading YomuVerse"
      />
    )
  }

  if (isReader) {
    return (
      <main className="h-full min-h-0 w-full overflow-hidden bg-bg">
        <Outlet />
      </main>
    )
  }

  // The shell is mounted from the first frame but stays unpainted until the splash decision is
  // settled. That is what removes the brief homepage flash on a cold start.
  const shellRevealed = splashPhase === 'hidden'

  return (
    <>
      <AnimatePresence>
        {showSplash ? (
          <StartupSplash
            key="startup-splash"
            leaving={splashPhase === 'leaving'}
            reducedMotion={reducedMotion}
            elapsedMs={splashElapsedMs}
          />
        ) : null}
      </AnimatePresence>
      <div
        data-testid="app-shell"
        className="flex h-full min-h-0 w-full overflow-hidden bg-bg"
        style={{
          opacity: shellRevealed ? 1 : 0,
          transition: `opacity ${reducedMotion ? 0 : 260}ms ease`
        }}
      >
        <Sidebar
        collapsed={collapsed}
        onToggle={() => void setCollapsed(!collapsed)}
        version={version}
        badges={{
          extensions: {
            count: extensionUpdates,
            label:
              extensionUpdates === 1
                ? 'extension update available'
                : 'extension updates available',
            tone: 'notify'
          },
          updates: {
            count: updatesCount,
            label: updatesCount === 1 ? 'title with unread chapters' : 'titles with unread chapters',
            tone: 'notify'
          }
        }}
      />
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        {/* The list → details crossing is the only route change that changes the screen's job. */}
        <ScreenTransition>
          <Outlet />
        </ScreenTransition>
      </main>
      <AppShortcutOverlay open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <AppTourHost idle={shellRevealed && !shortcutsOpen} />
      {/* FR-ABOUT-05f/05h/05n: the icon, its panel and the launch card, mounted once for the app.
          The version is the one main reported, so the "Updated to X" card has a real basis. */}
      <UpdaterHost
        version={version}
        context={{
          tourActive,
          inReader: false,
          splashVisible: showSplash,
          otherPopupOpen: shortcutsOpen,
          onMainPage: true
        }}
      />
      </div>
    </>
  )
}
