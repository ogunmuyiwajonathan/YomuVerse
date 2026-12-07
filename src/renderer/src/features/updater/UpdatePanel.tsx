/**
 * The update panel (FR-ABOUT-05h), opened from the floating icon.
 *
 * It is a portalled, edge-anchored popover rather than a modal: the icon is the anchor, and the
 * panel sits on the side the icon is snapped away from, so opening it never covers the thing the
 * user just pressed. Every label, number and action comes from the shared policy and the one
 * updater store (FR-ABOUT-05j); this file only arranges them.
 *
 * Geometry, class strings and the store-bound handlers live in `./updateLayout`, both so the icon
 * and the panel share one icon square (`ICON_SIZE`) and so this file exports nothing but the
 * component (fast refresh).
 */

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'

import {
  clampProgress,
  formatBytes,
  hasUpdate,
  iconVisible,
  primaryAction,
  iconPositionToPixels
} from '@shared/updater/policy'
import type { UpdaterState } from '@shared/updater/types'
import { useSettings } from '@/store/settings'
import { useUpdaterStore } from '@/store/updater'
import { ReleaseNotes } from './ReleaseNotes'
import {
  EDGE_MARGIN,
  ESTIMATED_PANEL_HEIGHT,
  ICON_SIZE,
  iconInsets,
  PANEL_WIDTH,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
  onEscapeKeyDown,
  panelActions,
  panelPosition,
  pressOutsidePanel,
  pressRestart,
  readViewport,
  releaseHeader,
  restartWarningText,
  restartWarningVisible,
  type Viewport
} from './updateLayout'

/**
 * FR-ABOUT-05h: the panel has content for every phase that still owns a release, including a
 * failed download. `hasUpdate` deliberately excludes `error` (there is no download to offer), so
 * the error phase is named here rather than broadening a shared rule the icon also uses.
 *
 * The panel is a popover anchored to the icon, so it can never outlive it: whenever the icon is
 * gone (Later, offline, skipped with a held release) the panel closes with it in the same render,
 * whatever left `panelOpen` set.
 */
function shouldRenderPanel(state: UpdaterState): boolean {
  if (state.release === null) return false
  if (!iconVisible(state)) return false
  // A background re-check keeps the surface mounted while a release is held (FR-ABOUT-05q), so the
  // panel's focus and a half-confirmed Restart are not lost for the mock's 400 ms.
  if (state.phase === 'checking') return true
  if (hasUpdate(state)) return true
  return state.phase === 'error'
}

/**
 * The open panel. It is a separate component so closing the panel unmounts it and its local state
 * — the half-confirmed Restart — resets by construction instead of through a reset effect.
 */
function PanelBody(): ReactElement | null {
  // Primitive slices only: `state()` builds a fresh object and would re-render on every write.
  const action = useUpdaterStore((store) => primaryAction(store))
  const phase = useUpdaterStore((store) => store.phase)
  const release = useUpdaterStore((store) => store.release)
  const progress = useUpdaterStore((store) => store.progress)
  const error = useUpdaterStore((store) => store.error)
  const skippedVersion = useUpdaterStore((store) => store.skippedVersion)
  const downloadsInProgress = useUpdaterStore((store) => store.downloadsInProgress)
  const waitingForConnection = useUpdaterStore((store) => store.waitingForConnection)
  const iconPosition = useUpdaterStore((store) => store.iconPosition)
  const closePanel = useUpdaterStore((store) => store.closePanel)
  const sidebarCollapsed = useSettings((state) => state.sidebarCollapsed === true)
  const insets = useMemo(() => iconInsets(sidebarCollapsed), [sidebarCollapsed])

  const actions = panelActions()

  const [viewport, setViewport] = useState<Viewport>(readViewport)
  const [panelHeight, setPanelHeight] = useState<number | null>(null)
  /** Set only after the first Restart press while downloads are still running. */
  const [restartWarned, setRestartWarned] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    // FR-ABOUT-05h: a shrunk window must re-clamp the panel, so one listener owns the new size.
    const onResize = (): void => setViewport(readViewport())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const element = panelRef.current
    if (element === null) return
    // The panel's height depends on the notes and the phase, so it is measured rather than guessed;
    // observing the element catches both a content change and a width change in one place.
    const observer = new ResizeObserver(() => {
      setPanelHeight(element.getBoundingClientRect().height)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    // FR-ABOUT-05h: the primary action is the panel's starting point, so a keyboard user lands on
    // Download / Restart / Retry rather than on whatever the window had focused before. On close the
    // focus goes back to the icon that opened the panel, never to `<body>` — the same rule
    // `RowActionsMenu` follows.
    primaryRef.current?.focus()
    return () => {
      if (typeof document === 'undefined') return
      document.querySelector<HTMLElement>('[data-updater-icon]')?.focus()
    }
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined') return
    const icon = iconPositionToPixels(iconPosition, ICON_SIZE, viewport, insets)

    const onPointerDown = (event: PointerEvent): void => {
      const insidePanel = panelRef.current?.contains(event.target as Node) === true
      if (pressOutsidePanel({ x: event.clientX, y: event.clientY }, insidePanel, icon)) {
        closePanel()
      }
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      onEscapeKeyDown(event, closePanel)
    }
    // Capture so a press on any surface closes the panel before that surface reacts to it.
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [iconPosition, viewport, closePanel, insets])

  const width = Math.max(0, Math.min(PANEL_WIDTH, viewport.width - EDGE_MARGIN * 2))
  const iconPoint = iconPositionToPixels(iconPosition, ICON_SIZE, viewport, insets)
  const position = panelPosition(iconPoint, viewport, {
    width,
    height: panelHeight ?? ESTIMATED_PANEL_HEIGHT
  })

  if (release === null) return null

  const { versionLine, meta } = releaseHeader(release)
  const percent = clampProgress(progress ?? 0)
  const totalText = formatBytes(release.sizeBytes)
  const downloadedText =
    release.sizeBytes === null ? '' : formatBytes((release.sizeBytes * percent) / 100)
  const progressText = totalText === '' ? `${percent}%` : `${percent}% — ${downloadedText} of ${totalText}`
  const skipped = skippedVersion === release.version
  const errorMessage = error ?? 'The update could not be prepared. Try again.'

  // FR-ABOUT-05h: one polite live region for the phase changes sighted users see — the heading
  // swap, the progress bar giving way to Restart, a failure. The percentage is the progressbar's
  // own job and is not repeated here on every tick.
  const announcement =
    phase === 'checking'
      ? 'Checking for updates…'
      : phase === 'ready'
        ? 'Download complete — ready to restart.'
        : phase === 'error'
          ? errorMessage
          : waitingForConnection
            ? 'Waiting for connection — the download will continue when you are back online.'
            : phase === 'downloading'
              ? 'Download started.'
              : ''

  const restart = (): void => {
    pressRestart({ warned: restartWarned, warn: () => setRestartWarned(true) })
  }

  const panel = (
    <div
      ref={panelRef}
      role="dialog"
      aria-labelledby="update-panel-title"
      data-testid="update-panel"
      className="fixed z-50 space-y-3 rounded-card border border-border bg-surface-raised p-4 text-sm shadow-lg"
      style={{ left: position.left, top: position.top, width }}
    >
      <header className="space-y-1">
        <h2 id="update-panel-title" className="text-base font-semibold">
          {phase === 'ready' ? 'Ready to update' : 'Update available'}
        </h2>
        <p className="font-medium text-text">{versionLine}</p>
        {meta === '' ? null : <p className="text-xs text-text-muted">{meta}</p>}
      </header>

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {release.critical ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-pill bg-accent/15 px-2 py-0.5 text-xs text-accent">
            Important update
          </span>
          <p className="text-xs text-text-muted">
            Download and restart when you're ready — nothing restarts on its own.
          </p>
        </div>
      ) : null}

      <ReleaseNotes markdown={release.notes} className="max-h-64 overflow-y-auto pr-1" />

      {phase === 'checking' ? (
        // A re-check while a release is held keeps the panel mounted; say so instead of an empty body.
        <p role="status" className="text-sm text-text-muted">
          Checking for updates…
        </p>
      ) : waitingForConnection ? (
        // FR-ABOUT-05q: the download is paused, not broken. This is a calm state, so it uses no
        // error colour and shows no percentage that is not moving; Retry starts the transfer again.
        <div className="space-y-2">
          <p className="text-sm text-text-muted">
            Waiting for connection — the download will continue when you're back online.
          </p>
          <button
            ref={primaryRef}
            type="button"
            onClick={actions.download}
            className={PRIMARY_BUTTON}
          >
            Retry
          </button>
        </div>
      ) : phase === 'downloading' ? (
        <div className="space-y-2">
          <div
            role="progressbar"
            aria-label="Download progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-2 overflow-hidden rounded-pill bg-surface"
          >
            <div
              className="h-full rounded-pill bg-accent transition-[width] duration-150 motion-reduce:transition-none"
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs tabular-nums text-text-muted">{progressText}</p>
            <button type="button" onClick={actions.cancel} className={SECONDARY_BUTTON}>
              Cancel
            </button>
          </div>
        </div>
      ) : action === 'download' ? (
        <button ref={primaryRef} type="button" onClick={actions.download} className={PRIMARY_BUTTON}>
          Download
        </button>
      ) : action === 'restart' ? (
        restartWarningVisible(restartWarned, downloadsInProgress) ? (
          <div className="space-y-2 rounded-card bg-surface p-2">
            <p className="text-xs text-text-muted">{restartWarningText(downloadsInProgress)}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={restart} className={PRIMARY_BUTTON}>
                Restart anyway
              </button>
              <button
                type="button"
                onClick={() => setRestartWarned(false)}
                className={SECONDARY_BUTTON}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button ref={primaryRef} type="button" onClick={restart} className={PRIMARY_BUTTON}>
            Restart to update
          </button>
        )
      ) : action === 'retry' ? (
        <div className="space-y-2">
          {/* The store already stores plain language (FR-UI-01); never the raw IPC text. */}
          <p className="text-sm text-text-muted">{errorMessage}</p>
          <button ref={primaryRef} type="button" onClick={actions.retry} className={PRIMARY_BUTTON}>
            Retry
          </button>
        </div>
      ) : null}

      <p className="text-xs text-text-muted">
        Your library, downloads and settings are not touched by an update.
      </p>

      <footer className="flex flex-wrap items-center gap-2">
        {release.url === null ? null : (
          <a href={release.url} target="_blank" rel="noreferrer noopener" className={SECONDARY_BUTTON}>
            View on GitHub
          </a>
        )}
        <button type="button" onClick={actions.later} className={SECONDARY_BUTTON}>
          Later
        </button>
        {skipped || phase === 'ready' ? null : (
          <button type="button" onClick={actions.skip} className={SECONDARY_BUTTON}>
            Skip this version
          </button>
        )}
      </footer>
    </div>
  )

  // A DOM-less render (the node test suite, any pre-DOM render) has nowhere to portal to, so the
  // same markup is returned inline; the real Electron renderer always portals to `document.body`.
  if (typeof document === 'undefined') return panel
  return createPortal(panel, document.body)
}

/**
 * FR-ABOUT-05h: the panel exists only while it is open and there is something to say — a waiting
 * update, a running or finished download, a paused one, or a failed one with a Retry. Everything
 * else is the icon's business, not the panel's.
 */
export function UpdatePanel(): ReactElement | null {
  const visible = useUpdaterStore((store) => store.panelOpen && shouldRenderPanel(store))
  if (!visible) return null
  return <PanelBody />
}
