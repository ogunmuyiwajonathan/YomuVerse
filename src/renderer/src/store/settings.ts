import { create } from 'zustand'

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
  load: () => Promise<void>
  setSidebarCollapsed: (collapsed: boolean) => Promise<void>
  setAutoCollapsed: (auto: boolean) => void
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

  load: async () => {
    try {
      const stored = await window.api.settingsGet()
      const collapsed = stored.sidebarCollapsed === true
      set({
        sidebarCollapsed: collapsed,
        loaded: true,
        showAdultContent: stored.showAdultContent === true,
        adultConfirmedAt: stored.adultConfirmedAt ?? null
      })
    } catch {
      // A failed read must not block the shell; fall back to expanded and adult-safe.
      set({ sidebarCollapsed: false, loaded: true, showAdultContent: false, adultConfirmedAt: null })
    }
  },

  setSidebarCollapsed: async (collapsed) => {
    // An explicit choice is the user's: it wins over any temporary auto-collapse and it is
    // the only thing that is ever persisted.
    set({ sidebarCollapsed: collapsed, autoCollapsed: false })
    try {
      await window.api.settingsSet({ sidebarCollapsed: collapsed })
    } catch {
      // Persistence is best-effort here; the IPC layer surfaces real failures.
    }
  },

  setAutoCollapsed: (auto) => {
    if (get().autoCollapsed !== auto) set({ autoCollapsed: auto })
  }
}))