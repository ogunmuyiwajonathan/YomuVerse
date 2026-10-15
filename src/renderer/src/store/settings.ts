import { create } from 'zustand'

interface SettingsState {
  /** null until the first settings:get round-trip completes. */
  sidebarCollapsed: boolean | null
  loaded: boolean
  load: () => Promise<void>
  setSidebarCollapsed: (collapsed: boolean) => Promise<void>
}

/**
 * Stage 0 persists through IPC (settings:get / settings:set), never localStorage (SRS 2.5, NFR-08).
 * Stage 1b keeps this interface and swaps the storage internals.
 */
export const useSettings = create<SettingsState>((set, get) => ({
  sidebarCollapsed: null,
  loaded: false,

  load: async () => {
    try {
      const stored = await window.api.settingsGet()
      const collapsed = stored['sidebarCollapsed'] === true
      set({ sidebarCollapsed: collapsed, loaded: true })
    } catch {
      // A failed read must not block the shell; fall back to expanded.
      set({ sidebarCollapsed: false, loaded: true })
    }
  },

  setSidebarCollapsed: async (collapsed) => {
    // Optimistic: the sidebar must respond instantly even while the write is in flight.
    if (get().sidebarCollapsed !== collapsed) set({ sidebarCollapsed: collapsed })
    try {
      await window.api.settingsSet({ sidebarCollapsed: collapsed })
    } catch {
      // Persistence is best-effort in Stage 0; Stage 1b surfaces this.
    }
  }
}))
