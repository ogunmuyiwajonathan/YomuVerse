/**
 * The `settings.json` contract (Stage 1b, SRS 5.5) — shared by main, preload and renderer.
 *
 * Pure data + validation only: no Node and no DOM APIs, so `src/renderer` can type the IPC
 * surface against it. The file I/O lives in `src/main/data/`.
 *
 * - Load: validated against the v1 schema; unknown keys are dropped, bad keys fall back to
 *   their individual defaults. A missing file returns defaults. An *unparseable* file is
 *   backed up to `settings.json.bak-<timestamp>` and defaults are returned (DAT-03).
 * - Save: atomic write-then-rename, so a crash cannot leave a half-written file.
 */

import { validateViewPrefs } from './uiPrefs'
import { EMPTY_READING, validateReading, type ReadingState } from './reading'
import { clampBrightness } from './reader/brightness'
import { clampControlsAlpha } from './reader/controlsAlpha'
import { COLOUR_FILTER_DEFAULT, clampColourFilter, type ColourFilter } from './reader/colourFilters'
import {
  DEFAULT_CUSTOM_BACKGROUND,
  READER_BACKGROUNDS,
  parseReaderColor,
  type ReaderBackground
} from './reader/surface'

/** FR-RDR-35: a saved per-title choice. Only the mode fields are per title; fit stays global. */
export interface ReaderTitleView {
  mode: 'webtoon' | 'paged'
  direction: 'ltr' | 'rtl'
  stripGaps: boolean
}

/** FR-RDR-43: the page column is capped at 40–100 % of the window width. */
export const MAX_PAGE_WIDTH_MIN = 40
export const MAX_PAGE_WIDTH_MAX = 100

export function clampMaxPageWidth(value: number): number {
  if (!Number.isFinite(value)) return MAX_PAGE_WIDTH_MAX
  return Math.min(MAX_PAGE_WIDTH_MAX, Math.max(MAX_PAGE_WIDTH_MIN, Math.round(value)))
}

export interface ReaderSettings {
  /** FR-RDR-07 / FR-RDR-30: `horizontal` is a first-class mode, not a paged variant. */
  mode: 'webtoon' | 'horizontal' | 'paged'
  direction: 'ltr' | 'rtl'
  /** FR-RDR-07: the two strip modes differ by the gap between pages. */
  stripGaps: boolean
  /** FR-RDR-35: saved view per `sourceId:mangaId`, so another title keeps the global default. */
  perTitle: Record<string, ReaderTitleView>
  fit: 'width' | 'height' | 'original'
  /** FR-RDR-04: the zoom factor the reader opened at last time, clamped to its steps. */
  zoom: number
  /**
   * The surface behind the pages. `default` follows the app theme (the blue/navy `bg-bg`);
   * the rest are fixed, and `custom` is validated by `parseReaderColor` before it reaches CSS.
   */
  background: ReaderBackground
  backgroundCustom: string
  /** FR-RDR-06a: 30..100, 100 = no dim; a black scrim over the pages only. */
  brightness: number
  /**
   * FR-RDR-46: a treatment for the artwork — `gray`, `invert` or a warm `night` tint. `none` keeps
   * the colours the site sent. Applied to the page images only, never the bar or the drawer.
   */
  colourFilter: ColourFilter
  /** FR-RDR-39: hold the display awake while the Reader is open. Default on. */
  keepAwake: boolean
  autoScrollSpeed: number
  pauseOnBlur: boolean
  endOfChapter: 'prompt' | 'continue' | 'stop'
  pageTurnSeconds: number
  /** FR-RDR-43: 40..100 % of the window width; the page column is centred inside it. */
  maxPageWidth: number
  /** FR-RDR-42: paged-mode thirds turn pages; the middle toggles controls. */
  clickZones: boolean
  /** FR-RDR-37: Always visible in a normal window; Auto-hide applies in fullscreen/focus. */
  topBar: 'always' | 'auto'
  /** FR-RDR-38: Off removes the scrubber and its listeners. */
  scrubber: 'off' | 'auto' | 'always'
  /**
   * FR-RDR-52: how much of the page reads through the chrome that floats over it — the top bar,
   * the scrubber and its bubble, the counter and the status pills. One of 100 / 85 / 70 / 50;
   * 100 is the shipped surface. The drawer and the chapter list never fade.
   */
  controlsAlpha: number
}

export interface Settings {
  version: 1
  sidebarCollapsed: boolean
  /**
   * FR-NAV-09 (owner ask 2026-11-18): the rail is unpinned. It rests as the icon rail and expands
   * over the content when the pointer reaches it or the keyboard focuses into it. Off by default —
   * a rail that moves is a choice, not a surprise — and it has nothing to do with the collapsed
   * icon rail, which is already small.
   */
  sidebarAutoHide: boolean
  /** FR-SET-09: 'system' follows prefers-reduced-motion; 'on'/'off' override it. */
  reduceMotion: 'system' | 'on' | 'off'
  /**
   * FR-UI-04: per-screen layout choices (list/grid, sort, tab, selected source). A validated
   * string map keyed by the registry in `uiPrefs.ts`; never component state, never localStorage.
   */
  ui: { viewPrefs: Record<string, string> }
  theme: 'dark' | 'light' | 'system' | 'amoled'
  accent: string
  fontScale: number
  /**
   * Shell zoom, 1 = 100 %, 0.8–1.25. The window is frameless: `WindowBar` counter-scales its own
   * height so the Windows caption buttons stay on it at every factor. See D-54 and D-71.
   */
  uiZoom: number
  /** FR-DSC-02: the one-time Discover opt-in. No AniList request happens while this is false. */
  discoveryEnabled: boolean
  /**
   * FR-NOV-01: the Novels section shell. Forced off until the desktop release (owner
   * 2026-12-03) — `validateSettings` always returns false so older profiles stay shut.
   */
  novelsEnabled: boolean
  /**
   * The Sources screen's language filter: canonical language labels (see `novelLanguages.ts`).
   * A fresh install starts on English only; an empty list is a deliberate "none selected" state.
   */
  novelPluginLanguages: string[]
  showAdultContent: boolean
  adultConfirmedAt: string | null
  blurAdultCovers: boolean
  incognito: boolean
  /**
   * FR-LIB-08 (2026-12-04): start every launch with Incognito on. It is the same switch, not a
   * second privacy mode; the session can still turn it off.
   */
  incognitoOnLaunch: boolean
  setupCompleted: boolean
  /** 0 = not started; 1..6 is the step a first launch resumes at (FR-SETUP-07). */
  setupStep: number
  repos: string[]
  /** FR-DATA-01: chosen Downloads folder; null means `<Data folder>/downloads`. */
  downloadsDir: string | null
  /**
   * FR-DL-08: the folder the engine's own Local source reads. Null means no folder; the
   * setting is re-applied to the engine on every launch (auto-scan) and on Rescan.
   */
  localSourceDir: string | null
  reader: ReaderSettings
  /** Per-chapter resume points and the manga's last read chapter (Stage 3). */
  reading: ReadingState
  updates: { intervalHours: number; skipCompleted: boolean; notify: boolean }
  tray: { startMinimized: boolean; closeToTray: boolean; launchAtLogin: boolean }
  downloads: {
    maxConcurrent: number
    /** Sources in parallel; written to the engine's server.conf at the next launch. */
    maxSourcesInParallel: number
    autoDownloadNext: boolean
    keepAfterRead: boolean
    compress: boolean
    /** FR-DL-09: queue the next N unread chapters when a chapter opens; 0 is off. */
    nextWhileReading: number
    /** FR-DL-09: delete a chapter's files once it is read; permanent, so the UI confirms. */
    autoDeleteAfterRead: boolean
    /** FR-DL-09: keep only the newest N downloaded chapters per title; 0 keeps all. */
    keepLastPerManga: number
    /** FR-DL-09: total downloads size cap in MB; 0 means no cap. */
    storageCapMb: number
    /** FR-SET-11: on slow or metered networks; caps the engine at one source and trims preloads. */
    dataSaver: boolean
  }
  storage: { cacheLimitMb: number; autoBackup: 'off' | 'daily' | 'weekly'; keepBackups: number; backupDir: string | null }
  shortcuts: Record<string, string>
  /** First-run tours (FR-UI-09 / FR-RDR-50): true once that tour finished or was skipped. */
  tours: { app: boolean; reader: boolean }
  /**
   * FR-UI-09: the step a paused tour resumes at. `tours` stays false while a tour is merely
   * paused, so quitting mid-tour picks up here instead of restarting at step 0.
   */
  tourProgress: { app: number; reader: number }
}

export const SETTINGS_FILE = 'settings.json'

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  sidebarCollapsed: false,
  sidebarAutoHide: false,
  reduceMotion: 'system',
  ui: { viewPrefs: {} },
  theme: 'dark',
  accent: 'blue',
  fontScale: 1.0,
  uiZoom: 1,
  discoveryEnabled: false,
  novelsEnabled: false,
  novelPluginLanguages: ['English'],
  showAdultContent: false,
  adultConfirmedAt: null,
  blurAdultCovers: true,
  incognito: false,
  incognitoOnLaunch: false,
  setupCompleted: false,
  setupStep: 0,
  repos: [],
  downloadsDir: null,
  localSourceDir: null,
  reader: {
    mode: 'webtoon',
    direction: 'ltr',
    stripGaps: false,
    perTitle: {},
    fit: 'original',
    zoom: 1,
    background: 'default',
    backgroundCustom: DEFAULT_CUSTOM_BACKGROUND,
    brightness: 100,
    colourFilter: COLOUR_FILTER_DEFAULT,
    keepAwake: true,
    autoScrollSpeed: 4,
    pauseOnBlur: true,
    endOfChapter: 'prompt',
    pageTurnSeconds: 8,
    maxPageWidth: 100,
    clickZones: true,
    topBar: 'auto',
    scrubber: 'auto',
    controlsAlpha: 100
  },
  reading: EMPTY_READING,
  updates: { intervalHours: 12, skipCompleted: true, notify: true },
  tray: { startMinimized: false, closeToTray: false, launchAtLogin: false },
  downloads: {
    maxConcurrent: 2,
    maxSourcesInParallel: 6,
    autoDownloadNext: false,
    keepAfterRead: true,
    compress: false,
    nextWhileReading: 0,
    autoDeleteAfterRead: false,
    keepLastPerManga: 0,
    storageCapMb: 0,
    dataSaver: false
  },
  storage: { cacheLimitMb: 500, autoBackup: 'off', keepBackups: 5, backupDir: null },
  shortcuts: {},
  tours: { app: false, reader: false },
  tourProgress: { app: 0, reader: 0 }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 80 % is the floor: the app stays readable while still giving a meaningfully denser layout.
 * Windows draws the caption buttons in device pixels, so `WindowBar` counter-scales its height
 * by `--ui-zoom` to stay exactly 64 px tall at every factor (D-54, D-71); below 80 % the UI text
 * stops being comfortable at 100 % display scaling.
 */
export const UI_ZOOM_MIN = 0.8
/** 125 % is the ceiling: past it the setup wizard and content pages overflow (owner, 2026-12-15). */
export const UI_ZOOM_MAX = 1.25
/** Ctrl + and Ctrl − move in tenths, so every step lands on a readable percentage. */
export const UI_ZOOM_STEP = 0.1
/** Ctrl 0 returns to the layout everything is designed at. */
export const UI_ZOOM_RESET = 1

/** Round to whole percent and clamp into the supported range; garbage becomes 100 %. */
export function clampUiZoom(value: number): number {
  if (!Number.isFinite(value)) return UI_ZOOM_RESET
  const percent = Math.round(value * 100)
  return Math.min(UI_ZOOM_MAX, Math.max(UI_ZOOM_MIN, percent / 100))
}

function pickString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

function pickNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function pickBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function pickOneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

function pickStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

/**
 * A tour step index is only meaningful inside the current step list, so a hand-edited or stale
 * value is clamped to a sane range instead of trusting it (`MAX_TOUR_STEPS` is well above any
 * real tour, and the host clamps to the actual length before starting).
 */
const MAX_TOUR_STEPS = 24

function pickStepIndex(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(MAX_TOUR_STEPS, Math.max(0, Math.trunc(value)))
}

/**
 * The Sources language filter. A missing or malformed value (a settings file written before the
 * filter existed) starts on English; an explicit empty array is kept, because "no languages
 * selected" is a real state the Sources screen can show and the user can leave with one click.
 */
function pickLanguages(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_SETTINGS.novelPluginLanguages]
  const seen = new Set<string>()
  for (const item of value) {
    if (typeof item !== 'string') continue
    const label = item.trim()
    if (label !== '') seen.add(label)
  }
  return [...seen]
}

/**
 * Settings files written before the presets existed only knew `dark` (the themed default) and
 * `light`. New files never write `dark`, so mapping it to `default` is safe and keeps the new
 * Black preset distinct from the old value.
 */
function validateBackground(value: unknown): ReaderBackground {
  if (value === 'dark') return 'default'
  return pickOneOf(value, READER_BACKGROUNDS, 'default')
}

function validatePerTitle(value: unknown): Record<string, ReaderTitleView> {
  if (!isRecord(value)) return {}
  const out: Record<string, ReaderTitleView> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (!isRecord(entry)) continue
    out[key] = {
      mode: pickOneOf(entry['mode'], ['webtoon', 'paged'] as const, 'paged'),
      direction: pickOneOf(entry['direction'], ['ltr', 'rtl'] as const, 'rtl'),
      stripGaps: entry['stripGaps'] === true
    }
  }
  return out
}

function validateReader(value: unknown): ReaderSettings {
  const d = DEFAULT_SETTINGS.reader
  if (!isRecord(value)) return { ...d }
  return {
    mode: pickOneOf(value['mode'], ['webtoon', 'horizontal', 'paged'] as const, d.mode),
    direction: pickOneOf(value['direction'], ['ltr', 'rtl'] as const, d.direction),
    stripGaps: pickBoolean(value['stripGaps'], d.stripGaps),
    perTitle: validatePerTitle(value['perTitle']),
    fit: pickOneOf(value['fit'], ['width', 'height', 'original'] as const, d.fit),
    // A hand-edited zoom outside the stepper's range would make the reader unreadable.
    zoom: Math.min(4, Math.max(0.5, pickNumber(value['zoom'], d.zoom))),
    background: validateBackground(value['background']),
    backgroundCustom:
      parseReaderColor(pickString(value['backgroundCustom'], d.backgroundCustom)) ??
      d.backgroundCustom,
    // FR-RDR-06a: below 30 % the page stops being readable, above 100 it would be a brightener.
    brightness: clampBrightness(pickNumber(value['brightness'], d.brightness)),
    // FR-RDR-46: an unrecognised treatment is the shipped look, never a half-applied filter.
    colourFilter: clampColourFilter(value['colourFilter']),
    // FR-RDR-39: default on; only an explicit false turns it off.
    keepAwake: pickBoolean(value['keepAwake'], d.keepAwake),
    autoScrollSpeed: pickNumber(value['autoScrollSpeed'], d.autoScrollSpeed),
    pauseOnBlur: pickBoolean(value['pauseOnBlur'], d.pauseOnBlur),
    endOfChapter: pickOneOf(value['endOfChapter'], ['prompt', 'continue', 'stop'] as const, d.endOfChapter),
    pageTurnSeconds: pickNumber(value['pageTurnSeconds'], d.pageTurnSeconds),
    maxPageWidth: clampMaxPageWidth(pickNumber(value['maxPageWidth'], d.maxPageWidth)),
    clickZones: pickBoolean(value['clickZones'], d.clickZones),
    topBar: pickOneOf(value['topBar'], ['always', 'auto'] as const, d.topBar),
    scrubber: pickOneOf(value['scrubber'], ['off', 'auto', 'always'] as const, d.scrubber),
    // FR-RDR-52: a hand-edited value snaps to the nearest step; the ladder is the setting.
    controlsAlpha: clampControlsAlpha(pickNumber(value['controlsAlpha'], d.controlsAlpha))
  }
}

/** Validate an unknown parsed value into a full `Settings`. Unknown keys are dropped. */
export function validateSettings(parsed: unknown): Settings {
  const d = DEFAULT_SETTINGS
  if (!isRecord(parsed)) return structuredClone(d)
  const updates = isRecord(parsed['updates']) ? parsed['updates'] : {}
  const tray = isRecord(parsed['tray']) ? parsed['tray'] : {}
  const ui = isRecord(parsed['ui']) ? parsed['ui'] : {}
  const downloads = isRecord(parsed['downloads']) ? parsed['downloads'] : {}
  const storage = isRecord(parsed['storage']) ? parsed['storage'] : {}
  const adultAt = parsed['adultConfirmedAt']
  const backupDir = storage['backupDir']
  const downloadsDir = parsed['downloadsDir']
  const localSourceDir = parsed['localSourceDir']
  const shortcuts = parsed['shortcuts']
  const tours = isRecord(parsed['tours']) ? parsed['tours'] : {}
  const progress = isRecord(parsed['tourProgress']) ? parsed['tourProgress'] : {}
  return {
    version: 1,
    sidebarCollapsed: pickBoolean(parsed['sidebarCollapsed'], d.sidebarCollapsed),
    sidebarAutoHide: pickBoolean(parsed['sidebarAutoHide'], d.sidebarAutoHide),
    reduceMotion: pickOneOf(parsed['reduceMotion'], ['system', 'on', 'off'] as const, d.reduceMotion),
    ui: { viewPrefs: validateViewPrefs(ui['viewPrefs']) },
    theme: pickOneOf(parsed['theme'], ['dark', 'light', 'system', 'amoled'] as const, d.theme),
    accent: pickString(parsed['accent'], d.accent),
    fontScale: pickNumber(parsed['fontScale'], d.fontScale),
    uiZoom: clampUiZoom(pickNumber(parsed['uiZoom'], d.uiZoom)),
    discoveryEnabled: pickBoolean(parsed['discoveryEnabled'], d.discoveryEnabled),
    // FR-NOV-01: respects the saved choice (default off). Forcing it back to false here made
    // the Settings toggle dead; the lazy routes keep startup cost at zero while it is off.
    novelsEnabled: pickBoolean(parsed['novelsEnabled'], d.novelsEnabled),
    novelPluginLanguages: pickLanguages(parsed['novelPluginLanguages']),
    showAdultContent: pickBoolean(parsed['showAdultContent'], d.showAdultContent),
    adultConfirmedAt: typeof adultAt === 'string' || adultAt === null ? adultAt : d.adultConfirmedAt,
    blurAdultCovers: pickBoolean(parsed['blurAdultCovers'], d.blurAdultCovers),
    incognito: pickBoolean(parsed['incognito'], d.incognito),
    incognitoOnLaunch: pickBoolean(parsed['incognitoOnLaunch'], d.incognitoOnLaunch),
    setupCompleted: pickBoolean(parsed['setupCompleted'], d.setupCompleted),
    setupStep: Math.min(6, Math.max(0, Math.trunc(pickNumber(parsed['setupStep'], d.setupStep)))),
    repos: pickStringArray(parsed['repos']),
    downloadsDir:
      typeof downloadsDir === 'string' && downloadsDir.trim() !== ''
        ? downloadsDir
        : d.downloadsDir,
    localSourceDir:
      typeof localSourceDir === 'string' && localSourceDir.trim() !== ''
        ? localSourceDir
        : d.localSourceDir,
    reader: validateReader(parsed['reader']),
    reading: validateReading(parsed['reading']),
    updates: {
      intervalHours: pickNumber(updates['intervalHours'], d.updates.intervalHours),
      skipCompleted: pickBoolean(updates['skipCompleted'], d.updates.skipCompleted),
      notify: pickBoolean(updates['notify'], d.updates.notify)
    },
    tray: {
      startMinimized: pickBoolean(tray['startMinimized'], d.tray.startMinimized),
      closeToTray: pickBoolean(tray['closeToTray'], d.tray.closeToTray),
      launchAtLogin: pickBoolean(tray['launchAtLogin'], d.tray.launchAtLogin)
    },
    downloads: {
      maxConcurrent: Math.min(8, Math.max(1, Math.trunc(pickNumber(downloads['maxConcurrent'], d.downloads.maxConcurrent)))),
      maxSourcesInParallel: Math.min(
        20,
        Math.max(1, Math.trunc(pickNumber(downloads['maxSourcesInParallel'], d.downloads.maxSourcesInParallel)))
      ),
      autoDownloadNext: pickBoolean(downloads['autoDownloadNext'], d.downloads.autoDownloadNext),
      keepAfterRead: pickBoolean(downloads['keepAfterRead'], d.downloads.keepAfterRead),
      compress: pickBoolean(downloads['compress'], d.downloads.compress),
      nextWhileReading: Math.min(
        10,
        Math.max(0, Math.trunc(pickNumber(downloads['nextWhileReading'], d.downloads.nextWhileReading)))
      ),
      autoDeleteAfterRead: pickBoolean(downloads['autoDeleteAfterRead'], d.downloads.autoDeleteAfterRead),
      keepLastPerManga: Math.min(
        1000,
        Math.max(0, Math.trunc(pickNumber(downloads['keepLastPerManga'], d.downloads.keepLastPerManga)))
      ),
      storageCapMb: Math.min(
        1048576,
        Math.max(0, Math.trunc(pickNumber(downloads['storageCapMb'], d.downloads.storageCapMb)))
      ),
      dataSaver: pickBoolean(downloads['dataSaver'], d.downloads.dataSaver)
    },
    storage: {
      cacheLimitMb: pickNumber(storage['cacheLimitMb'], d.storage.cacheLimitMb),
      autoBackup: pickOneOf(storage['autoBackup'], ['off', 'daily', 'weekly'] as const, d.storage.autoBackup),
      keepBackups: pickNumber(storage['keepBackups'], d.storage.keepBackups),
      backupDir: typeof backupDir === 'string' || backupDir === null ? backupDir : d.storage.backupDir
    },
    shortcuts:
      isRecord(shortcuts) &&
      Object.values(shortcuts).every((v) => typeof v === 'string')
        ? (shortcuts as Record<string, string>)
        : {},
    tours: {
      app: pickBoolean(tours['app'], d.tours.app),
      reader: pickBoolean(tours['reader'], d.tours.reader)
    },
    tourProgress: {
      app: pickStepIndex(progress['app'], d.tourProgress.app),
      reader: pickStepIndex(progress['reader'], d.tourProgress.reader)
    }
  }
}
