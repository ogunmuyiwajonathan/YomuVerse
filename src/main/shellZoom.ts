import type { BrowserWindow } from 'electron'
import { clampUiZoom } from '@shared/settings'

/**
 * Shell zoom (D-71).
 *
 * The frameless window's caption buttons are drawn by Windows in device pixels, so the page
 * may grow to 150 % and shrink to 80 %. `WindowBar` counter-scales its height by the same
 * factor, which keeps the buttons on a 64 px strip at every setting. `clampUiZoom` owns that
 * range; this module owns the live factor.
 *
 * `lockShellZoom` re-applies this factor whenever Chromium tries to restore its own persisted
 * per-origin zoom (or a trackpad pinch sneaks past the visual-zoom limit), so the shell can only
 * change through `ui:setZoom` in the renderer's own zoom shortcuts.
 */
let factor = 1

/** The factor the shell is pinned to. Starts at 100 % until the renderer reads its saved value. */
export function getShellZoom(): number {
  return factor
}

/** Clamp, remember and apply a zoom factor to one window. Returns what was actually applied. */
export function applyShellZoom(win: BrowserWindow, value: number): number {
  factor = clampUiZoom(value)
  win.webContents.setZoomFactor(factor)
  return factor
}
