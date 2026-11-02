import { create } from 'zustand'

import { isValidViewPref, type ViewPrefKey, type ViewPrefValues } from '@shared/uiPrefs'
import { reportFailure } from '@/lib/errors'

interface SettingsState {
  /** null until the first settings:get round-trip completes. */
  sidebarCollapsed: boolean | null
  /** The user's saved choice. Never written by auto-collapse (D-42). */
  loaded: boolean
  /**
   * D-17's three-state adult gate, read from the same `settings.json` field the setup wizard
   * writes. One source of truth, two entry points (wizard today, Settings later) — never a
   * second toggle with its own storage.
   */
  showAdultContent: boolean
  /** When the owner confirmed the 18+ notice, or null if they never did. */
  adultConfirmedAt: string | null
  /**
   * Temporary, in-memory only. True while the window is too narrow to carry a 264px rail.
   * It deliberately does NOT touch `sidebarCollapsed`, so widening the window restores the
   * saved preference instead of stranding the sidebar open when it no longer fits.
   */
  autoCollapsed: boolean
  /**
   * FR-UI-04: layout choices keyed by the shared registry. Loaded with the rest of the settings,
   * written back through `settings:set` on every change (a change is a click, not a keystroke).
   */
  viewPrefs: Record<string, string>
  load: () => Promise<void>
  setSidebarCollapsed: (collapsed: boolean) => Promise<void>
  setAutoCollapsed: (auto: boolean) => void
  setViewPref: <K extends ViewPrefKey>(key: K, value: ViewPrefValues[K]) => Promise<void>
  /**
   * FR-NSFW-05/07: the one adult switch. Turning it on records the confirmation, turning it off is
   * the one-click re-lock and leaves the confirmation date alone (the wizard's off path does the
   * same, so both entry points write identical state).
   */
  setShowAdultContent: (on: boolean) => Promise<void>
}

/**
 * Stage 0 persists through IPC (settings:get / settings:set), never localStorage (SRS 2.5, NFR-08).
 *
 * A first launch (no settings file) resolves to `sidebarCollapsed: false` - the sidebar
 * opens EXPANDED. Only afterwards does the app remember the choice (D-42).
 */
export const useSettings = create<SettingsState>((set, get) => ({
  sidebarCollapsed: null,
  loaded: false,
  showAdultContent: false,
  adultConfirmedAt: null,
  autoCollapsed: false,
  viewPrefs: {},

  load: async () => {
    try {
      const stored = await window.api.settingsGet()
      const collapsed = stored.sidebarCollapsed === true
      set({
        sidebarCollapsed: collapsed,
        loaded: true,
        showAdultContent: stored.showAdultContent === true,
        adultConfirmedAt: stored.adultConfirmedAt ?? null,
        viewPrefs: stored.ui?.viewPrefs ?? {}
      })
    } catch {
      // A failed read must not block the shell; fall back to expanded and adult-safe.
      set({
        sidebarCollapsed: false,
        loaded: true,
        showAdultContent: false,
        adultConfirmedAt: null,
        viewPrefs: {}
      })
    }
  },

  setSidebarCollapsed: async (collapsed) => {
    // An explicit choice is the user's: it wins over any temporary auto-collapse and it is
    // the only thing that is ever persisted.
    set({ sidebarCollapsed: collapsed, autoCollapsed: false })
    try {
      await window.api.settingsSet({ sidebarCollapsed: collapsed })
    } catch (cause) {
      // The rail keeps the choice for this session; the technical reason belongs in the log.
      reportFailure('settings:sidebarCollapsed', cause)
    }
  },

  /**
   * FR-UI-04: remember a layout choice.
   *
   * `settings:set` merges at the TOP level only, so the whole `viewPrefs` map is sent every time.
   * Sending one key would replace the map and silently forget the other screens' choices.
   */
  setViewPref: async (key, value) => {
    if (!isValidViewPref(key, value)) return
    const current = get().viewPrefs
    if (current[key] === value) return
    const next = { ...current, [key]: value }
    // Paint first: the click must feel instant even if the write is slow.
    set({ viewPrefs: next })
    try {
      await window.api.settingsSet({ ui: { viewPrefs: next } })
    } catch (cause) {
      reportFailure(`settings:viewPref:${key}`, cause)
    }
  },

  setAutoCollapsed: (auto) => {
    if (get().autoCollapsed !== auto) set({ autoCollapsed: auto })
  },

  setShowAdultContent: async (on) => {
    // Paint first so the toggle and every gated list react on the same frame as the click.
    const confirmedAt = on ? new Date().toISOString() : get().adultConfirmedAt
    set(on ? { showAdultContent: true, adultConfirmedAt: confirmedAt } : { showAdultContent: false })
    try {
      await window.api.settingsSet(
        on
          ? { showAdultContent: true, adultConfirmedAt: confirmedAt ?? new Date().toISOString() }
          : { showAdultContent: false }
      )
    } catch (cause) {
      // Reverting would be worse than leaving it: the next launch reads the stored value.
      reportFailure('settings:showAdultContent', cause)
    }
  }
}))