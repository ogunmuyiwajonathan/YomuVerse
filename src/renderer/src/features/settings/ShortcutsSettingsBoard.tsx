import { useEffect, useMemo, useRef } from 'react'
import { create } from 'zustand'

import { appKeyRows } from '@/lib/appKeys'
import {
  GLOBAL_SHORTCUTS,
  findConflict,
  parseBinding,
  resolveShortcuts,
  serializeBinding,
  type Shortcut
} from '@/lib/shortcuts'
import { useSettings } from '@/store/settings'

import { SettingsBoard } from './SettingsBoard'

const MODIFIER_KEYS: ReadonlySet<string> = new Set(['Control', 'Shift', 'Alt', 'Meta'])
const NO_MODIFIER_HINT = 'Include Ctrl, Alt or Shift'
const UNSUPPORTED_KEY_HINT = "That key can't be used in a shortcut"

export interface ShortcutCaptureNotice {
  readonly text: string
  readonly kind: 'hint' | 'error'
}

export interface PendingRebind {
  readonly binding: string
  readonly conflictId: string
}

export interface ShortcutCaptureState {
  /** The id being rebound, or null when no row is listening. */
  readonly id: string | null
  readonly notice: ShortcutCaptureNotice | null
  /** Set only when clearing `conflictId` actually frees the chord — see `pendingFor`. */
  readonly pending: PendingRebind | null
  start: (id: string) => void
  stop: () => void
  show: (notice: ShortcutCaptureNotice, pending?: PendingRebind | null) => void
}

/**
 * FR-SET-03 capture state lives here rather than in component state so the exact handler
 * the keydown listener wires can be driven headlessly: this repo's vitest runs in node
 * (no jsdom), so the tests call `onBoardKeydown` with synthetic events and then render the
 * real component to assert what reaches the screen. One Settings screen mounts at a time
 * and the board stops capture on unmount, so the module scope cannot leak between screens.
 */
export const useShortcutCapture = create<ShortcutCaptureState>((set) => ({
  id: null,
  notice: null,
  pending: null,
  start: (id) => set({ id, notice: null, pending: null }),
  stop: () => set({ id: null, notice: null, pending: null }),
  show: (notice, pending = null) => set({ notice, pending })
}))

/** The human action name for a registry id, from the same table the `?` overlay shows. */
function actionName(id: string, resolved: readonly Shortcut[]): string {
  const index = resolved.findIndex((shortcut) => shortcut.id === id)
  return index === -1 ? id : appKeyRows(resolved)[index].action
}

/**
 * The "Rebind anyway" offer, but only when it can work: clearing the other row frees the
 * chord only if that row holds it as an override AND its default is a different chord. A
 * chord held by a default (Ctrl+B on the sidebar toggle) cannot be freed by clearing
 * anything — the message alone names the action to rebind first.
 */
function pendingFor(conflict: Shortcut, binding: string): PendingRebind | null {
  const base = GLOBAL_SHORTCUTS.find((item) => item.id === conflict.id)
  const heldAsOverride = useSettings.getState().shortcuts[conflict.id] !== undefined
  const frees = heldAsOverride && base !== undefined && serializeBinding(base) !== binding
  return frees ? { binding, conflictId: conflict.id } : null
}

export interface CaptureKeyEvent {
  readonly key: string
  readonly ctrlKey: boolean
  readonly shiftKey: boolean
  readonly altKey: boolean
}

export interface CaptureKeyContext {
  readonly resolved: readonly Shortcut[]
  readonly setShortcut: (id: string, binding: string | null) => Promise<void>
}

/**
 * One captured keydown — the body of the board's capture-phase listener. It writes through
 * `setShortcut` only when the chord clears the same rules stored strings face: at least one
 * modifier (`parseBinding`), a round-trip back through the resolver, and no other action
 * holding the chord (`findConflict`). Otherwise it records the notice the board renders
 * inline and announces.
 */
export function onBoardKeydown(event: CaptureKeyEvent, context: CaptureKeyContext): void {
  const capture = useShortcutCapture.getState()
  const id = capture.id
  if (id === null) return

  if (event.key === 'Escape') {
    capture.stop()
    return
  }
  // Ctrl alone is not a chord: wait for a non-modifier key.
  if (MODIFIER_KEYS.has(event.key)) return

  const { ctrlKey: ctrl, shiftKey: shift, altKey: alt } = event
  if (!ctrl && !shift && !alt) {
    capture.show({ text: NO_MODIFIER_HINT, kind: 'hint' })
    return
  }

  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  const chord = { ctrl, shift, alt, key }
  const binding = serializeBinding(chord)
  // Round-trip guard: keys like "+" or Space break parseBinding, and an override the
  // resolver cannot parse would silently fall back to the default.
  if (parseBinding(binding) === null) {
    capture.show({ text: UNSUPPORTED_KEY_HINT, kind: 'hint' })
    return
  }

  const conflict = findConflict(context.resolved, chord, id)
  if (conflict !== null) {
    capture.show(
      {
        text: `${binding} is already used by ${actionName(conflict.id, context.resolved)}.`,
        kind: 'error'
      },
      pendingFor(conflict, binding)
    )
    return
  }

  capture.stop()
  void context.setShortcut(id, binding)
}

/** The "Rebind anyway" offer: free the other row, re-check, then take the chord. */
export async function rebindAnyway(context: CaptureKeyContext): Promise<void> {
  const capture = useShortcutCapture.getState()
  const id = capture.id
  const pending = capture.pending
  if (id === null || pending === null) return

  await context.setShortcut(pending.conflictId, null)

  const parsed = parseBinding(pending.binding)
  const fresh = resolveShortcuts(useSettings.getState().shortcuts)
  const still = parsed === null ? null : findConflict(fresh, parsed, id)
  if (still !== null) {
    capture.show(
      {
        text: `${pending.binding} is already used by ${actionName(still.id, fresh)}.`,
        kind: 'error'
      },
      pendingFor(still, pending.binding)
    )
    return
  }

  capture.stop()
  await context.setShortcut(id, pending.binding)
}

/** Per-row Reset: drop this id's override and fall back to its SRS §9 default. */
export function resetOneShortcut(id: string): void {
  void useSettings.getState().setShortcut(id, null)
}

/** Header Reset to defaults: empty the whole override map in one write. */
export function resetAllShortcuts(): void {
  void useSettings.getState().resetShortcuts()
}

/**
 * FR-SET-03: the rebindable key table over SRS §9's defaults.
 *
 * Capture runs on the board in the capture phase with propagation stopped, so a chord
 * pressed here never reaches the window-level handlers (navigation, palette, `?` overlay)
 * that would otherwise fire on it. Escape (or Cancel) leaves the row exactly as it was,
 * and every write goes through the store's `setShortcut`, which persists the whole map.
 */
export function ShortcutsSettingsBoard() {
  const shortcuts = useSettings((state) => state.shortcuts)
  const setShortcut = useSettings((state) => state.setShortcut)
  const resolved = useMemo(() => resolveShortcuts(shortcuts), [shortcuts])

  const captureId = useShortcutCapture((state) => state.id)
  const captureNotice = useShortcutCapture((state) => state.notice)
  const capturePending = useShortcutCapture((state) => state.pending)
  const startCapture = useShortcutCapture((state) => state.start)
  const stopCapture = useShortcutCapture((state) => state.stop)

  const boardRef = useRef<HTMLDivElement | null>(null)
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const previousCaptureId = useRef<string | null>(null)

  useEffect(() => {
    if (captureId === null) return
    const board = boardRef.current
    if (board === null) return
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      onBoardKeydown(event, { resolved, setShortcut })
    }
    board.addEventListener('keydown', onKeyDown, true)
    return () => board.removeEventListener('keydown', onKeyDown, true)
  }, [captureId, resolved, setShortcut])

  // Capture must not outlive the board: the row is gone, so the listener is too.
  useEffect(() => () => useShortcutCapture.getState().stop(), [])

  // Focus returns to the row's own trigger once capture ends — saved or cancelled.
  useEffect(() => {
    const previous = previousCaptureId.current
    previousCaptureId.current = captureId
    if (previous !== null && captureId === null) {
      triggerRefs.current[previous]?.focus()
    }
  }, [captureId])

  const hasOverrides = Object.keys(shortcuts).length > 0
  const rows = appKeyRows(resolved)
  const announce =
    captureId === null
      ? ''
      : (captureNotice?.text ?? `Press a new shortcut for ${actionName(captureId, resolved)}`)

  return (
    <SettingsBoard
      title="Shortcuts"
      description="Press Change on a row, then press the keys you want — a chord another action already holds is refused before anything is saved."
    >
      <div ref={boardRef} className="rounded-card bg-surface-raised p-4">
        <div className="flex justify-end">
          <button
            type="button"
            data-testid="settings-shortcuts-reset-all"
            disabled={!hasOverrides}
            onClick={resetAllShortcuts}
            className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
          >
            Reset to defaults
          </button>
        </div>

        <table className="mt-3 w-full border-collapse text-sm">
          <caption className="sr-only">Global keyboard shortcuts</caption>
          <thead>
            <tr className="text-left text-xs text-text-muted">
              <th scope="col" className="border-b border-border pb-2 font-medium">
                Action
              </th>
              <th scope="col" className="border-b border-border pb-2 font-medium">
                Shortcut
              </th>
              <th scope="col" className="border-b border-border pb-2 text-right font-medium">
                <span className="sr-only">Controls</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {resolved.map((shortcut, index) => {
              const action = rows[index].action
              const isCapturing = captureId === shortcut.id
              const hasOverride = shortcuts[shortcut.id] !== undefined
              const base = GLOBAL_SHORTCUTS.find((item) => item.id === shortcut.id)
              const isRebound =
                hasOverride && base !== undefined && shortcut.label !== base.label
              return (
                <tr
                  key={shortcut.id}
                  data-testid={`settings-shortcuts-row-${shortcut.id}`}
                  className="align-middle"
                >
                  <th
                    scope="row"
                    className="border-t border-border py-2.5 pr-3 text-left text-sm font-normal"
                  >
                    {action}
                  </th>
                  <td className="border-t border-border py-2.5 pr-3">
                    <span
                      data-testid={`settings-shortcuts-chord-${shortcut.id}`}
                      className={`font-mono text-xs ${isRebound ? 'text-text' : 'text-text-muted'}`}
                    >
                      {isCapturing ? 'Press a key…' : shortcut.label}
                    </span>
                    {isRebound ? (
                      <span className="ml-2 rounded-pill border border-border px-1.5 py-0.5 text-[10px] text-text-muted">
                        custom
                      </span>
                    ) : null}
                    {isCapturing && captureNotice !== null ? (
                      <p
                        className={`mt-1 text-xs ${
                          captureNotice.kind === 'error' ? 'text-danger' : 'text-text-muted'
                        }`}
                      >
                        {captureNotice.text}
                      </p>
                    ) : null}
                    {isCapturing && capturePending !== null ? (
                      <button
                        type="button"
                        data-testid="settings-shortcuts-rebind-anyway"
                        onClick={() => void rebindAnyway({ resolved, setShortcut })}
                        className="hit-target mt-1 cursor-pointer rounded-pill border border-warning px-2 py-0.5 text-xs text-warning transition-colors hover:bg-warning/10"
                      >
                        Rebind anyway
                      </button>
                    ) : null}
                  </td>
                  <td className="border-t border-border py-2.5 text-right">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        ref={(node) => {
                          triggerRefs.current[shortcut.id] = node
                        }}
                        data-testid={`settings-shortcuts-change-${shortcut.id}`}
                        aria-label={
                          isCapturing
                            ? `Cancel capturing the shortcut for ${action}`
                            : `Change the shortcut for ${action}`
                        }
                        onClick={() => {
                          if (isCapturing) stopCapture()
                          else startCapture(shortcut.id)
                        }}
                        className={`hit-target cursor-pointer rounded-pill border px-3 py-1 text-xs transition-colors ${
                          isCapturing
                            ? 'border-accent bg-accent/10 text-accent'
                            : 'border-border text-text-muted hover:border-accent hover:text-text'
                        }`}
                      >
                        {isCapturing ? 'Cancel' : 'Change'}
                      </button>
                      {hasOverride ? (
                        <button
                          type="button"
                          data-testid={`settings-shortcuts-reset-${shortcut.id}`}
                          aria-label={`Reset the shortcut for ${action} to its default`}
                          onClick={() => resetOneShortcut(shortcut.id)}
                          className="hit-target cursor-pointer rounded-pill px-2 py-1 text-xs text-text-muted transition-colors hover:text-text"
                        >
                          Reset
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <p
          role="status"
          aria-live="polite"
          data-testid="settings-shortcuts-announce"
          className="sr-only"
        >
          {announce}
        </p>
      </div>
    </SettingsBoard>
  )
}
