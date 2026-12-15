import { create } from 'zustand'

/**
 * Whether demo mode (FR-UI-09, the tour's in-memory data) is active right
 * now, mirrored from main's `demo:status`. The shell polls it while mounted
 * (AppLayout) because demo entry happens outside React (tour host, capture
 * tooling). Surfaces that must stay quiet in demo captures - the updater
 * host, the sidebar update signals, the engine footer - read this one flag
 * instead of each inventing a check.
 */
interface DemoState {
  active: boolean
  refresh: () => Promise<boolean>
}

export const useDemoStore = create<DemoState>((set) => ({
  active: false,
  refresh: async () => {
    const bridge = window.api
    if (!bridge?.demoStatus) return false
    try {
      const result = await bridge.demoStatus()
      const active = result.ok === true && result.data === true
      set({ active })
      return active
    } catch {
      return false
    }
  }
}))
