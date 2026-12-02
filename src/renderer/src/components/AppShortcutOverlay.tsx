/**
 * Stage 7 (FR-UI-07): the app-wide `?` shortcut overlay.
 *
 * A labelled dialog showing every registered app shortcut. `?` opens it, Esc closes, focus is
 * trapped while it is open and returns to the trigger on close. It never opens in the reader,
 * where `?` belongs to the reader's own cheat sheet.
 */

import { useEffect, useMemo, useRef } from 'react'

import { appKeyRows } from '@/lib/appKeys'
import { resolveShortcuts } from '@/lib/shortcuts'
import { useSettings } from '@/store/settings'

export interface AppShortcutOverlayProps {
  readonly open: boolean
  readonly onClose: () => void
}

export function AppShortcutOverlay({ open, onClose }: AppShortcutOverlayProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  // FR-SET-03: rows show the resolved chords, so a rebound shortcut is advertised as
  // what it actually is; with no overrides this is the default registry order.
  const shortcutOverrides = useSettings((s) => s.shortcuts)
  const rows = useMemo(() => appKeyRows(resolveShortcuts(shortcutOverrides)), [shortcutOverrides])

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab') return
      const focusables = dialogRef.current?.querySelectorAll<HTMLElement>('button, [href], input')
      if (focusables === undefined || focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/60 pt-[10vh]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        data-testid="app-shortcut-overlay"
        className="w-[min(34rem,calc(100vw-2rem))] rounded-card border border-border bg-surface p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-text">Keyboard shortcuts</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            data-testid="app-shortcut-close"
            className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted hover:border-accent hover:text-text"
          >
            Close
          </button>
        </div>
        <dl className="mt-4 divide-y divide-white/5" data-testid="app-shortcut-rows">
          {rows.map((row) => (
            // Keyed by action (unique per registry id), not by keys: a rebound chord could
            // collide with another row's label without breaking the list.
            <div key={row.action} className="flex items-center justify-between gap-4 py-2">
              <dt className="text-sm text-text-muted">{row.action}</dt>
              <dd className="shrink-0 rounded border border-border bg-surface-raised px-2 py-0.5 font-mono text-[11px] text-text">
                {row.keys}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[11px] text-text-subtle">Press ? anytime outside the reader.</p>
      </div>
    </div>
  )
}
