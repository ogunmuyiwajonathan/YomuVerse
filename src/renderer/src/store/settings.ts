import { create } from 'zustand'

import {
  DEFAULT_SETTINGS,
  type ReaderSettings,
  type Settings
} from '@shared/settings'
import {
  EMPTY_READING,
  clearProgress,
  finishProgress,
  mergeReading,
  saveProgress,
  type ReadingState,
  type SaveProgressInput
} from '@shared/reading'
import { isValidViewPref, type ViewPrefKey, type ViewPrefValues } from '@shared/uiPrefs'
import { reportFailure } from '@/lib/errors'

/**
 * `settings:set` merges at the top level only and reads the file before writing, so two
 * overlapping writes can lose one another. Every write waits for the previous one; the reader
 * saves on a debounce, which makes overlap likely rather than theoretical.
 */
let writeChain: Promise<unknown> = Promise.resolve()

function persist(patch: Partial<Settings>): Promise<void> {
  const write = writeChain.then(() => window.api.settingsSet(patch))
  writeChain = write.catch(() => undefined)
  return write.then(
    () => undefined,
    (cause) => reportFailure('settings:write', cause)
  )
}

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
  /** FR-NOV-01: forced off until the desktop release (owner 2026-12-03). */
  novelsEnabled: boolean
  /** The Sources screen's language filter, persisted like every other setting. */
  novelPluginLanguages: string[]
  /** FR-NAV-09: the rail slides in on hover instead of holding its column. Off by default. */
  sidebarAutoHide: boolean
  /** FR-SET-09: OS preference, forced on, or forced off. */
  reduceMotion: 'system' | 'on' | 'off'
  /** FR-SET-10: the stored palette choice; `lib/theme` decides what is painted. */
  theme: 'dark' | 'light' | 'system' | 'amoled'
  /** FR-SET-01: the accent preset id; `lib/accent` paints it and falls back to blue. */
  accent: string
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
  /**
   * FR-SET-03: per-id shortcut overrides (canonical strings like "Ctrl+Shift+K"), keyed by
   * registry id. `{}` means every default in `GLOBAL_SHORTCUTS` is in force; `resolveShortcuts`
   * overlays this map on the defaults at every consumer.
   */
  shortcuts: Record<string, string>
  /** First-run tours: true once finished or skipped (D-61 whole-object write on setTourSeen). */
  tours: { app: boolean; reader: boolean }
  /**
   * FR-UI-09: the step a paused tour resumes at. Written on every step change, cleared when the
   * tour finishes or is ended on purpose, so quitting mid-tour resumes instead of restarting.
   */
  tourProgress: { app: number; reader: number }
  /**
   * Stage 3: the reader's own settings (fit, zoom, and the rest of the schema). Loaded with the
   * rest of `settings.json`; the reader writes a full copy on every change.
   */
  reader: ReaderSettings
  /** Per-chapter resume points and the last chapter read per manga. */
  reading: ReadingState
  /**
   * FR-LIB-08 / FR-RDR-49 rule 5: while incognito is on the reader neither reads saved
   * progress nor writes any: no resume point, no Recent entry, no statistics. The flag lives in
   * `settings.json`, so it survives a restart; the Library chip and the Settings switch both
   * flip it, and the reader shows a pill while it is on.
   */
  incognito: boolean
  /** FR-LIB-08: the persisted launch default for the same switch. */
  incognitoOnLaunch: boolean
  /** FR-DSC-02: the Discover opt-in. False means the catalogue makes no request at all. */
  discoveryEnabled: boolean
  load: () => Promise<void>
  setSidebarCollapsed: (collapsed: boolean) => Promise<void>
  setSidebarAutoHide: (on: boolean) => Promise<void>
  setReduceMotion: (value: 'system' | 'on' | 'off') => Promise<void>
  /** FR-SET-10: store the palette choice and paint it immediately. */
  setTheme: (value: 'dark' | 'light' | 'system' | 'amoled') => Promise<void>
  /** FR-SET-01: store the accent preset and paint it immediately. */
  setAccent: (value: string) => Promise<void>
  setAutoCollapsed: (auto: boolean) => void
  setViewPref: <K extends ViewPrefKey>(key: K, value: ViewPrefValues[K]) => Promise<void>
  /** FR-SET-03: set one shortcut's override, or pass null to reset that id to its default. */
  setShortcut: (id: string, binding: string | null) => Promise<void>
  /** FR-SET-03: drop every override — the registry returns to its defaults. */
  resetShortcuts: () => Promise<void>
  setReader: (patch: Partial<ReaderSettings>) => Promise<void>
  /** Writes a page position; callers debounce this. */
  saveReading: (input: SaveProgressInput) => Promise<void>
  /** The last page was reached: keep the row marked read, stop resuming into it. */
  finishReading: (sourceId: string, mangaId: number, chapterId: number) => Promise<void>
  clearReading: (sourceId: string, mangaId: number, chapterId: number) => Promise<void>
  /**
   * Replaces the whole reading state in one write. Recent uses it for its display-info backfill
   * (several rows, one settings write) and for Undo after removing a row.
   */
  replaceReading: (reading: ReadingState) => Promise<void>
  /** Re-reads progress from disk; used when a screen becomes visible again. */
  refreshReading: () => Promise<void>
  /**
   * FR-NSFW-05/07: the one adult switch. Turning it on records the confirmation, turning it off is
   * the one-click re-lock and leaves the confirmation date alone (the wizard's off path does the
   * same, so both entry points write identical state).
   */
  setShowAdultContent: (on: boolean) => Promise<void>
  /** FR-DSC-02: turn online discovery on or off; the one-time card and the Settings row both use it. */
  setDiscoveryEnabled: (on: boolean) => Promise<void>
  /** FR-NOV-01: turn the Novels section on or off. No-op while the section is shut down. */
  setNovelsEnabled: (on: boolean) => Promise<void>
  /** Remember the Sources language filter; an empty list means "no languages selected". */
  setNovelPluginLanguages: (languages: string[]) => Promise<void>
  /** D-61: mark one first-run tour seen; writes the whole `tours` object. */
  setTourSeen: (kind: 'app' | 'reader') => Promise<void>
  /** FR-UI-09: remember where a paused tour left off (0 clears it). */
  setTourProgress: (kind: 'app' | 'reader', stepIndex: number) => Promise<void>
  /**
   * Owner 2026-12-07: clear one first-run tour's flag so it runs again. Test-profile only — the
   * Settings button that calls it is shown only there.
   */
  setTourUnseen: (kind: 'app' | 'reader') => Promise<void>
  /**
   * FR-LIB-08: incognito reading. While on, the reader restores nothing and writes nothing —
   * no resume point, no Recent row, no statistics — and both the Library chip and the Settings
   * switch show it.
   */
  setIncognito: (on: boolean) => Promise<void>
  setIncognitoOnLaunch: (on: boolean) => Promise<void>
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
  novelsEnabled: false,
  novelPluginLanguages: [...DEFAULT_SETTINGS.novelPluginLanguages],
  sidebarAutoHide: false,
  reduceMotion: 'system',
  theme: 'dark',
  accent: 'blue',
  adultConfirmedAt: null,
  autoCollapsed: false,
  viewPrefs: {},
  shortcuts: {},
  tours: { app: false, reader: false },
  tourProgress: { app: 0, reader: 0 },
  reader: DEFAULT_SETTINGS.reader,
  reading: EMPTY_READING,
  incognito: false,
  incognitoOnLaunch: false,
  discoveryEnabled: false,

  load: async () => {
    try {
      const stored = await window.api.settingsGet()
      const collapsed = stored.sidebarCollapsed === true
      set({
        sidebarCollapsed: collapsed,
        loaded: true,
        showAdultContent: stored.showAdultContent === true,
        novelsEnabled: stored.novelsEnabled === true,
        novelPluginLanguages: stored.novelPluginLanguages,
        tours: {
          app: stored.tours?.app === true,
          reader: stored.tours?.reader === true
        },
        tourProgress: {
          app: Math.max(0, Math.trunc(stored.tourProgress?.app ?? 0)),
          reader: Math.max(0, Math.trunc(stored.tourProgress?.reader ?? 0))
        },
        sidebarAutoHide: stored.sidebarAutoHide === true,
        reduceMotion: stored.reduceMotion ?? 'system',
        theme: stored.theme ?? 'dark',
        accent: stored.accent ?? 'blue',
        adultConfirmedAt: stored.adultConfirmedAt ?? null,
        viewPrefs: stored.ui?.viewPrefs ?? {},
        shortcuts: stored.shortcuts,
        reader: stored.reader,
        // The launch default turns the same switch on; the session can still turn it off.
        incognito: stored.incognito === true || stored.incognitoOnLaunch === true,
        incognitoOnLaunch: stored.incognitoOnLaunch === true,
        discoveryEnabled: stored.discoveryEnabled === true,
        // A save that happened while the read was in flight must not be rewound.
        reading: mergeReading(get().reading, stored.reading)
      })
    } catch {
      // A failed read must not block the shell; fall back to expanded and adult-safe.
      set({
        sidebarCollapsed: false,
        loaded: true,
        showAdultContent: false,
        novelsEnabled: false,
        novelPluginLanguages: [...DEFAULT_SETTINGS.novelPluginLanguages],
        tours: { app: false, reader: false },
        tourProgress: { app: 0, reader: 0 },
        sidebarAutoHide: false,
        adultConfirmedAt: null,
        viewPrefs: {},
        shortcuts: {},
        incognito: false,
        incognitoOnLaunch: false,
        discoveryEnabled: false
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

  /**
   * FR-SET-03: one id's override. `settings:set` merges at the TOP level only, so the whole
   * `shortcuts` map is sent every time (same reason as `viewPrefs` above). `null` removes the
   * id, which puts that shortcut back on its default; writing an id equal to what is stored
   * is a no-op.
   */
  setShortcut: async (id, binding) => {
    const current = get().shortcuts
    if (binding === null) {
      if (!(id in current)) return
      const next = { ...current }
      delete next[id]
      set({ shortcuts: next })
      await persist({ shortcuts: next })
      return
    }
    if (current[id] === binding) return
    const next = { ...current, [id]: binding }
    set({ shortcuts: next })
    await persist({ shortcuts: next })
  },

  /** FR-SET-03: back to pure defaults in one write. */
  resetShortcuts: async () => {
    if (Object.keys(get().shortcuts).length === 0) return
    set({ shortcuts: {} })
    await persist({ shortcuts: {} })
  },

  setReader: async (patch) => {
    const next = { ...get().reader, ...patch }
    // Paint first: the fit button must answer on the click, not when the file is written.
    set({ reader: next })
    await persist({ reader: next })
  },

  saveReading: async (input) => {
    const next = saveProgress(get().reading, input)
    set({ reading: next })
    await persist({ reading: next })
  },

  finishReading: async (sourceId, mangaId, chapterId) => {
    const next = finishProgress(get().reading, sourceId, mangaId, chapterId)
    if (next === get().reading) return
    set({ reading: next })
    await persist({ reading: next })
  },

  clearReading: async (sourceId, mangaId, chapterId) => {
    const next = clearProgress(get().reading, sourceId, mangaId, chapterId)
    if (next === get().reading) return
    set({ reading: next })
    await persist({ reading: next })
  },

  replaceReading: async (reading) => {
    set({ reading })
    await persist({ reading })
  },

  refreshReading: async () => {
    try {
      const stored = await window.api.settingsGet()
      set({ reading: mergeReading(get().reading, stored.reading) })
    } catch (cause) {
      // The in-memory copy is still correct for this session; only the refresh failed.
      reportFailure('settings:refreshReading', cause)
    }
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
  },

  setDiscoveryEnabled: async (on) => {
    // Paint first: the tab and the opt-in card both read this boolean.
    set({ discoveryEnabled: on })
    try {
      await window.api.settingsSet({ discoveryEnabled: on })
    } catch (cause) {
      reportFailure('settings:discoveryEnabled', cause)
    }
  },

  setNovelsEnabled: async (on: boolean) => {
    // Forced off until the desktop release; ignore any attempt to re-enable.
    if (on) return
    set({ novelsEnabled: false })
    try {
      await window.api.settingsSet({ novelsEnabled: false })
    } catch (cause) {
      reportFailure('settings:novelsEnabled', cause)
    }
  },

  setTourSeen: async (kind) => {
    const current = get().tours
    const progress = get().tourProgress
    if (current[kind] && progress[kind] === 0) return
    const next = { ...current, [kind]: true }
    const nextProgress = { ...progress, [kind]: 0 }
    set({ tours: next, tourProgress: nextProgress })
    await persist({ tours: next, tourProgress: nextProgress })
  },

  setTourUnseen: async (kind) => {
    const current = get().tours
    const progress = get().tourProgress
    const next = { ...current, [kind]: false }
    const nextProgress = { ...progress, [kind]: 0 }
    set({ tours: next, tourProgress: nextProgress })
    await persist({ tours: next, tourProgress: nextProgress })
  },

  setTourProgress: async (kind, stepIndex) => {
    const index = Math.max(0, Math.trunc(stepIndex))
    const current = get().tourProgress
    if (current[kind] === index) return
    const next = { ...current, [kind]: index }
    set({ tourProgress: next })
    await persist({ tourProgress: next })
  },

  setNovelPluginLanguages: async (languages) => {
    // Paint first: the Available list and its count react on the click, not on the write.
    set({ novelPluginLanguages: languages })
    try {
      await window.api.settingsSet({ novelPluginLanguages: languages })
    } catch (cause) {
      reportFailure('settings:novelPluginLanguages', cause)
    }
  },

  setIncognito: async (on: boolean) => {
    // Paint first: the chip, the pill and the very next page turn all read this boolean.
    set({ incognito: on })
    try {
      await window.api.settingsSet({ incognito: on })
    } catch (cause) {
      reportFailure('settings:incognito', cause)
    }
  },

  setIncognitoOnLaunch: async (on: boolean) => {
    // The default is read at the next launch, not now: the switch above stays the live state.
    set({ incognitoOnLaunch: on })
    try {
      await window.api.settingsSet({ incognitoOnLaunch: on })
    } catch (cause) {
      reportFailure('settings:incognitoOnLaunch', cause)
    }
  },

  setSidebarAutoHide: async (on: boolean) => {
    // Paint first: the rail's hover behaviour is read on the next pointer move, not next launch.
    set({ sidebarAutoHide: on })
    try {
      await window.api.settingsSet({ sidebarAutoHide: on })
    } catch (cause) {
      reportFailure('settings:sidebarAutoHide', cause)
    }
  },

  setReduceMotion: async (value) => {
    set({ reduceMotion: value })
    try {
      await window.api.settingsSet({ reduceMotion: value })
    } catch (cause) {
      reportFailure('settings:reduceMotion', cause)
    }
  },

  setTheme: async (value) => {
    // Paint first: the palette is an attribute, not a round-trip.
    set({ theme: value })
    try {
      await window.api.settingsSet({ theme: value })
    } catch (cause) {
      reportFailure('settings:theme', cause)
    }
  },

  setAccent: async (value) => {
    set({ accent: value })
    try {
      await window.api.settingsSet({ accent: value })
    } catch (cause) {
      reportFailure('settings:accent', cause)
    }
  }
}))